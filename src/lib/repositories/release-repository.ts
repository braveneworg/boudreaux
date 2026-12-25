/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateReleaseData,
  PublishedReleaseCredits,
  PublishedReleaseDetailRow,
  PublishedReleaseFilters,
  PublishedReleaseListingRow,
  Release,
  ReleaseCountFilters,
  ReleaseCoverSource,
  ReleaseForDeletion,
  ReleaseListFilters,
  ReleaseListItem,
  ReleaseScalars,
  UpdateReleaseData,
} from '@/lib/types/domain/release';

import {
  addCredits,
  publishConfirmedCredits,
  syncCredits,
  type CreditPublication,
} from './_internal/credit-writes';
import { equalsText } from './_internal/filter-kit';
import { givenFields } from './_internal/given-fields';
import { deleteRelease } from './_internal/release-delete';
import {
  listedReleaseCredits,
  listedReleaseWithTracks,
  wholeRelease,
} from './_internal/release-detail';
import { publicationFilter, releaseFilter } from './_internal/release-filter';
import {
  adminListing,
  coversOfArtist,
  publicListing,
  releaseIdsWithoutByline,
} from './_internal/release-listings';
import { repository } from './_internal/repository';
import { projectionOf, toPartialRow, toRow } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';
import { listedRelease } from './_internal/visibility';

import type { ClientSession } from 'mongoose';

export type { CreditPublication };

/** What a release update writes with the release, in the same transaction. */
export interface ReleaseCreditsWrite {
  /**
   * The credits to store, in order: the first is the album artist. Absent,
   * the stored credits stay as they are.
   */
  artistIds?: string[];
  /** Set when the update publishes the release: the admin's decisions. */
  publish?: CreditPublication;
}

const NAME_FIELDS = ['id', 'title'] as const;
const TITLE_FIELDS = [...NAME_FIELDS, 'publishedAt', 'deletedOn'] as const;

/** Update the release, answering it as stored; NOT_FOUND when there is none. An undefined field is not written. */
const updateRelease = async (
  id: string,
  data: UpdateReleaseData,
  session: ClientSession | null = null
): Promise<unknown> => {
  return dataModel('release')
    .findOneAndUpdate({ _id: id }, { $set: givenFields(data) }, { returnDocument: 'after' })
    .session(session)
    .orFail()
    .lean();
};

/** The id and title of the release `filter` matches, or null. */
const namedBy = async (filter: object): Promise<{ id: string; title: string } | null> => {
  const stored = await dataModel('release').findOne(filter, projectionOf(NAME_FIELDS)).lean();
  return stored && toPartialRow('release', stored, NAME_FIELDS);
};

/**
 * Data access for releases, their links and credits, and the release delete.
 * Returns hand-written domain types; failures surface as `DataError`s,
 * translated here, at the repository's edge (ADR-0037): the release modules
 * behind it wrap no query. `runTransaction`, which they share with the one
 * repository not yet declared, still translates its own failures until
 * that repository is declared, and the edge hands such an error on as it is.
 */
export const ReleaseRepository = repository({
  /**
   * Create a release, under the id given if any, and credit the artists on
   * it, in order, in one transaction: a failure leaves no release to block a
   * retry by its title. Answers it with every relation.
   */
  createWithCredits: async (
    { id, ...fields }: CreateReleaseData,
    artistIds: string[]
  ): Promise<Release> => {
    const document = id === undefined ? fields : { ...fields, _id: id };
    return runTransaction(async (session) => {
      const [created] = await dataModel('release').create([document], { session });
      const stored = created.toObject();
      await addCredits(String(stored._id), artistIds, session);
      return wholeRelease(stored, session);
    });
  },

  /** Find a release by id with every relation, each in its order, or null. */
  findById: async (id: string): Promise<Release | null> => {
    const stored = await dataModel('release').findOne({ _id: id }).lean();
    return stored && wholeRelease(stored);
  },

  /**
   * Find many releases for the admin listing, newest first: scalars, up to
   * three covers and the credits. The grid renders no formats or links.
   */
  findMany: async (filters: ReleaseListFilters): Promise<ReleaseListItem[]> =>
    adminListing(filters),

  /**
   * The listed releases whose byline names nobody, by the rule every public
   * release read applies (ADR-0015), so the admin sees exactly the releases
   * the public sees without a byline.
   */
  findIdsWithoutByline: async (): Promise<string[]> => releaseIdsWithoutByline(),

  /**
   * Count releases matching an optional published filter (admin dashboard).
   * Soft-deleted releases never count — the trash view has its own list.
   */
  count: async ({ published }: ReleaseCountFilters = {}): Promise<number> => {
    const filter = { ...releaseFilter.notDeleted, ...publicationFilter(published) };
    return dataModel('release').countDocuments(filter).exec();
  },

  /**
   * Update a release, store the credits the write names and publish the
   * artists the admin confirmed, in one transaction (ADR-0015). A release is
   * never left public with half of a save behind it: a failure anywhere,
   * including a `CreditDecisionError` from the credit check, keeps none of
   * the write. Returns the release with every relation, as the transaction
   * left it.
   */
  updateWithCredits: async (
    id: string,
    data: UpdateReleaseData,
    { artistIds, publish }: ReleaseCreditsWrite
  ): Promise<Release> =>
    runTransaction(async (session) => {
      const stored = await updateRelease(id, data, session);
      if (artistIds) await syncCredits(id, artistIds, session);
      if (publish) await publishConfirmedCredits(id, publish, session);
      return wholeRelease(stored, session);
    }),

  /** Apply a partial update. Returns the updated scalars: no relations are read, so none are claimed. */
  updateData: async (id: string, data: UpdateReleaseData): Promise<ReleaseScalars> =>
    toRow('release', await updateRelease(id, data)),

  /**
   * Hard-delete a release by id and every row keyed to it, in one
   * transaction ({@link deleteRelease}). Returns the S3-cleanup view of what
   * was removed. Throws a `NOT_FOUND` `DataError` when no release has the id.
   */
  delete: async (id: string): Promise<ReleaseForDeletion> => deleteRelease(id),

  /**
   * Fetch a page of listed releases for the public listing, newest released
   * first, by an optional search term and an optional artist slug (releases
   * crediting that public artist).
   */
  findPublished: async (filters: PublishedReleaseFilters): Promise<PublishedReleaseListingRow[]> =>
    publicListing(filters),

  /**
   * Fetch a listed release with its playable tracks in order. With an
   * `artist` slug, only a release crediting that public artist matches, as
   * the listing's filter rules. Returns `null` when none does.
   */
  findPublishedWithTracks: async (
    id: string,
    artist?: string
  ): Promise<PublishedReleaseDetailRow | null> => listedReleaseWithTracks(id, artist),

  /**
   * Fetch a listed release's full credit order, each artist with its slug and
   * public gate fields: enough to name the album artist's page (ADR-0015).
   * Returns `null` when the release is not listed.
   */
  findPublishedCredits: async (id: string): Promise<PublishedReleaseCredits | null> =>
    listedReleaseCredits(id),

  /**
   * Fetch an artist's listed releases, newest first, each with its first
   * image's `src` as `coverUrl` (null when it has none). Used by the
   * bio-generation service to (a) build the lambda-input releases payload and
   * (b) append rights-cleared cover art to the image palette after generation.
   */
  findPublishedByArtistWithCovers: async (artistId: string): Promise<ReleaseCoverSource[]> =>
    coversOfArtist(artistId),

  /**
   * Find the first release whose title matches `title` case-insensitively.
   * Used by the find-or-create-release flow to dedupe by album title.
   */
  findByTitleInsensitive: async (
    title: string
  ): Promise<Pick<ReleaseScalars, (typeof TITLE_FIELDS)[number]> | null> => {
    const stored = await dataModel('release')
      .findOne({ title: equalsText(title) }, projectionOf(TITLE_FIELDS))
      .lean();
    return stored && toPartialRow('release', stored, TITLE_FIELDS);
  },

  /** Fetch the title of a listed release by id; null when missing, unpublished or soft-deleted. */
  findPublishedTitleById: async (id: string): Promise<{ id: string; title: string } | null> =>
    namedBy({ _id: id, ...listedRelease.filter }),

  /** Fetch the title of a release by id regardless of publish state. */
  findTitleById: async (id: string): Promise<{ id: string; title: string } | null> =>
    namedBy({ _id: id }),

  /** Lightweight existence check by release id. */
  existsById: async (id: string): Promise<boolean> =>
    Boolean(await dataModel('release').exists({ _id: id }).exec()),
});
