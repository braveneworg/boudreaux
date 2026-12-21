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
import { runQuery } from './_internal/map-mongo-error';
import { deleteRelease } from './_internal/release-delete';
import {
  listedReleaseCredits,
  listedReleaseWithTracks,
  wholeRelease,
} from './_internal/release-detail';
import {
  adminListing,
  coversOfArtist,
  publicListing,
  releaseIdsWithoutByline,
} from './_internal/release-listings';
import { publicationFilter, releaseFilter } from './_internal/release-where';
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
  const given = Object.entries(data).filter(([, value]) => value !== undefined);
  return dataModel('release')
    .findOneAndUpdate({ _id: id }, { $set: Object.fromEntries(given) }, { returnDocument: 'after' })
    .session(session)
    .orFail()
    .lean();
};

/** The id and title of the release `filter` matches, or null. */
const namedBy = (filter: object): Promise<{ id: string; title: string } | null> =>
  runQuery(async () => {
    const stored = await dataModel('release').findOne(filter, projectionOf(NAME_FIELDS)).lean();
    return stored && toPartialRow('release', stored, NAME_FIELDS);
  });

/**
 * Data-access layer for the Release model and its directly-owned relations
 * (ReleaseUrl, ArtistRelease), and for the release delete. Returns
 * hand-written domain types; failures surface as `DataError`s.
 */
export class ReleaseRepository {
  /**
   * Create a release and credit the given artists on it, in order, in one
   * transaction: a failure leaves no release behind, so a retry does not
   * meet its own title. Returns the release with every relation, as the
   * transaction left it.
   */
  static async createWithCredits(data: CreateReleaseData, artistIds: string[]): Promise<Release> {
    return runTransaction(async (session) => {
      const [created] = await dataModel('release').create([data], { session });
      const stored = created.toObject();
      await addCredits(String(stored._id), artistIds, session);
      return wholeRelease(stored, session);
    });
  }

  /** Find a release by id with every relation, each in its order; null when not found. */
  static async findById(id: string): Promise<Release | null> {
    return runQuery(async () => {
      const stored = await dataModel('release').findOne({ _id: id }).lean();
      return stored && wholeRelease(stored);
    });
  }

  /**
   * Find many releases for the admin listing, newest first: scalars, up to
   * three covers and the credits. The grid renders no formats or links.
   */
  static async findMany(filters: ReleaseListFilters): Promise<ReleaseListItem[]> {
    return runQuery(() => adminListing(filters));
  }

  /**
   * The listed releases whose byline names nobody, by the rule every public
   * release read applies (ADR-0015), so the admin sees exactly the releases
   * the public sees without a byline.
   */
  static async findIdsWithoutByline(): Promise<string[]> {
    return runQuery(releaseIdsWithoutByline);
  }

  /**
   * Count releases matching an optional published filter (admin dashboard).
   * Soft-deleted releases never count — the trash view has its own list.
   */
  static async count({ published }: ReleaseCountFilters = {}): Promise<number> {
    const filter = { ...releaseFilter.notDeleted, ...publicationFilter(published) };
    return runQuery(() => dataModel('release').countDocuments(filter).exec());
  }

  /**
   * Update a release, store the credits the write names and publish the
   * artists the admin confirmed, in one transaction (ADR-0015). A release is
   * never left public with half of a save behind it: a failure anywhere,
   * including a `CreditDecisionError` from the credit check, keeps none of
   * the write. Returns the release with every relation, as the transaction
   * left it.
   */
  static async updateWithCredits(
    id: string,
    data: UpdateReleaseData,
    { artistIds, publish }: ReleaseCreditsWrite
  ): Promise<Release> {
    return runTransaction(async (session) => {
      const stored = await updateRelease(id, data, session);
      if (artistIds) await syncCredits(id, artistIds, session);
      if (publish) await publishConfirmedCredits(id, publish, session);
      return wholeRelease(stored, session);
    });
  }

  /** Apply a partial update. Returns the updated scalars: no relations are read, so none are claimed. */
  static async updateData(id: string, data: UpdateReleaseData): Promise<ReleaseScalars> {
    return runQuery(async () => toRow('release', await updateRelease(id, data)));
  }

  /**
   * Hard-delete a release by id and every row keyed to it, in one
   * transaction ({@link deleteRelease}). Returns the S3-cleanup view of what
   * was removed. Throws a `NOT_FOUND` `DataError` when no release has the id.
   */
  static async delete(id: string): Promise<ReleaseForDeletion> {
    return deleteRelease(id);
  }

  /**
   * Fetch a page of listed releases for the public listing, newest released
   * first, by an optional search term and an optional artist slug (releases
   * crediting that public artist).
   */
  static async findPublished(
    filters: PublishedReleaseFilters
  ): Promise<PublishedReleaseListingRow[]> {
    return runQuery(() => publicListing(filters));
  }

  /**
   * Fetch a single listed release with its playable tracks in order. With an
   * `artist` slug, only a release the public artist holds a release credit
   * on matches, as the listing's artist filter rules. Returns `null` when
   * missing, unpublished or not credited to that artist.
   */
  static async findPublishedWithTracks(
    id: string,
    artist?: string
  ): Promise<PublishedReleaseDetailRow | null> {
    return runQuery(() => listedReleaseWithTracks(id, artist));
  }

  /**
   * Fetch a listed release's full credit order, each artist with its slug and
   * public gate fields: enough to name the album artist's page (ADR-0015).
   * Returns `null` when the release is missing, unpublished or soft-deleted.
   */
  static async findPublishedCredits(id: string): Promise<PublishedReleaseCredits | null> {
    return runQuery(() => listedReleaseCredits(id));
  }

  /**
   * Fetch an artist's listed releases, newest first, each with its first
   * image's `src` as `coverUrl` (null when it has none). Used by the
   * bio-generation service to (a) build the lambda-input releases payload and
   * (b) append rights-cleared cover art to the image palette after generation.
   */
  static async findPublishedByArtistWithCovers(artistId: string): Promise<ReleaseCoverSource[]> {
    return runQuery(() => coversOfArtist(artistId));
  }

  /**
   * Find the first release whose title matches `title` case-insensitively.
   * Used by the find-or-create-release flow to dedupe by album title.
   */
  static async findByTitleInsensitive(
    title: string
  ): Promise<Pick<ReleaseScalars, (typeof TITLE_FIELDS)[number]> | null> {
    return runQuery(async () => {
      const stored = await dataModel('release')
        .findOne({ title: equalsText(title) }, projectionOf(TITLE_FIELDS))
        .lean();
      return stored && toPartialRow('release', stored, TITLE_FIELDS);
    });
  }

  /** Fetch the title of a listed release by id; null when missing, unpublished or soft-deleted. */
  static async findPublishedTitleById(id: string): Promise<{ id: string; title: string } | null> {
    return namedBy({ _id: id, ...listedRelease.filter });
  }

  /** Fetch the title of a release by id regardless of publish state. */
  static async findTitleById(id: string): Promise<{ id: string; title: string } | null> {
    return namedBy({ _id: id });
  }

  /** Lightweight existence check by release id. */
  static async existsById(id: string): Promise<boolean> {
    return Boolean(await runQuery(() => dataModel('release').exists({ _id: id }).exec()));
  }
}
