/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  CreateFeaturedArtistData,
  FeaturedArtist,
  FeaturedArtistCountFilters,
  FeaturedArtistListFilters,
  UpdateFeaturedArtistData,
} from '@/lib/types/domain/featured-artist';

import { deleteRecords } from './_internal/delete-records';
import { featuredArtistWhere, featuredWindowAt } from './_internal/featured-artist-filter';
import { spotlightSort } from './_internal/featured-artist-order';
import {
  oneWithRelations,
  withoutHiddenOnlyArtists,
  withRelations,
} from './_internal/featured-artist-relations';
import { containsText } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { requireStored } from './_internal/require-stored';
import { toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';
import { publicArtist } from './_internal/visibility';

import type { ClientSession } from 'mongoose';

const toRows = (stored: readonly unknown[]): Array<Row<'featuredArtist'>> =>
  stored.map((row) => toRow('featuredArtist', row));

/** The published-or-draft filter; `undefined` adds none. */
const publishedFilter = (published: boolean | undefined): object =>
  published === true
    ? featuredArtistWhere.published
    : published === false
      ? featuredArtistWhere.unpublished
      : {};

/**
 * The admin-listing filter. The model has no `deletedOn` field, so the
 * `deleted` filter applies no constraint.
 */
const listFilter = ({ search, published }: FeaturedArtistListFilters): object => ({
  ...publishedFilter(published),
  ...(search && {
    $or: [{ displayName: containsText(search) }, { description: containsText(search) }],
  }),
});

/** What a write stores on the row: its fields, and the format and release it connects. */
const storedFields = ({
  artists: _artists,
  digitalFormat,
  release,
  ...fields
}: CreateFeaturedArtistData | UpdateFeaturedArtistData): Record<string, unknown> => ({
  ...fields,
  ...(digitalFormat && { digitalFormatId: digitalFormat.connect.id }),
  ...(release && { releaseId: release.connect.id }),
});

const idsOf = (named: Array<{ id: string }>): string[] => named.map(({ id }) => id);

/** The ids of the artists a write names: `connect` on create, `set` on update. */
const artistIdsOf = ({ artists }: CreateFeaturedArtistData | UpdateFeaturedArtistData): string[] =>
  artists ? idsOf('connect' in artists ? artists.connect : artists.set) : [];

/** Check every record a write names is stored, in the write's transaction: a missing one rolls it back. */
const requireConnected = async (
  data: CreateFeaturedArtistData | UpdateFeaturedArtistData,
  session: ClientSession
): Promise<void> => {
  const { digitalFormat, release } = data;
  await requireStored(
    'releaseDigitalFormat',
    digitalFormat ? [digitalFormat.connect.id] : [],
    session
  );
  await requireStored('release', release ? [release.connect.id] : [], session);
  await requireStored('artist', artistIdsOf(data), session);
};

/** Point the named artists at the row. */
const pointArtistsAt = async (
  rowId: string,
  artistIds: string[],
  session: ClientSession
): Promise<void> => {
  if (artistIds.length === 0) return;
  await dataModel('artist')
    .updateMany({ _id: { $in: artistIds } }, { $set: { featuredArtistId: rowId } })
    .session(session);
};

/** The row as stored, with the records it names; NOT_FOUND when no row has the id. */
const readRow = async (id: string, session: ClientSession | null = null): Promise<FeaturedArtist> =>
  oneWithRelations(
    toRow(
      'featuredArtist',
      await dataModel('featuredArtist').findById(id).session(session).orFail().lean()
    )
  );

/**
 * Data access for featured artists (spotlights). A row's artists are the
 * artists whose `featuredArtistId` points at it; its format and release are
 * linked by id. Reads return the hand-written domain types. Declared through
 * `repository()` (ADR-0037), so every method's failure leaves as a
 * vendor-neutral `DataError`.
 */
export const FeaturedArtistRepository = repository({
  /** Create a featured artist, returning it with the records it names. */
  create: async (data: CreateFeaturedArtistData): Promise<FeaturedArtist> => {
    const rowId = await runTransaction(async (session) => {
      await requireConnected(data, session);
      const [created] = await dataModel('featuredArtist').create([storedFields(data)], {
        session,
      });
      const id = String(created._id);
      await pointArtistsAt(id, artistIdsOf(data), session);
      return id;
    });
    return readRow(rowId);
  },

  /**
   * Find the spotlights visible on `currentDate` (published, within the
   * featured window), ordered by position then newest first, capped at `take`.
   * A row whose artists are all hidden is left out, and the rows returned name
   * public artists only (ADR-0015).
   */
  findFeatured: async (currentDate: Date, take: number): Promise<FeaturedArtist[]> => {
    const candidates = await dataModel('featuredArtist')
      .find({ ...featuredArtistWhere.published, ...featuredWindowAt(currentDate) })
      .sort(spotlightSort)
      .lean();
    const shown = await withoutHiddenOnlyArtists(toRows(candidates));
    return withRelations(shown.slice(0, take), publicArtist.filter);
  },

  /** Find featured artists for the admin listing, paged, by position then featured date. */
  findAll: async (filters: FeaturedArtistListFilters): Promise<FeaturedArtist[]> => {
    const { skip = 0, take = 50 } = filters;
    const found = await dataModel('featuredArtist')
      .find(listFilter(filters))
      .sort(spotlightSort)
      .skip(skip)
      .limit(take)
      .lean();
    return withRelations(toRows(found));
  },

  /** Count featured artists matching an optional published filter (admin dashboard). */
  count: async (filters: FeaturedArtistCountFilters = {}): Promise<number> =>
    dataModel('featuredArtist').countDocuments(publishedFilter(filters.published)),

  /** Find a single featured artist by id, or `null` if it does not exist. */
  findById: async (id: string): Promise<FeaturedArtist | null> => {
    const found = await dataModel('featuredArtist').findById(id).lean();
    return found ? oneWithRelations(toRow('featuredArtist', found)) : null;
  },

  /**
   * Update a featured artist by id, returning it with the records it names.
   * `artists.set` replaces its artists: the ones left out point at no row.
   */
  update: async (id: string, data: UpdateFeaturedArtistData): Promise<FeaturedArtist> => {
    await runTransaction(async (session) => {
      await dataModel('featuredArtist')
        .updateOne({ _id: id }, { $set: storedFields(data) })
        .session(session)
        .orFail();
      await requireConnected(data, session);
      if (!data.artists) return;
      const artistIds = artistIdsOf(data);
      await dataModel('artist')
        .updateMany(
          { featuredArtistId: id, _id: { $nin: artistIds } },
          { $set: { featuredArtistId: null } }
        )
        .session(session);
      await pointArtistsAt(id, artistIds, session);
    });
    return readRow(id);
  },

  /** Persist a new cover-art URL on a featured artist (no relations re-hydrated). */
  updateCoverArt: async (id: string, coverArt: string): Promise<void> => {
    await dataModel('featuredArtist').updateOne({ _id: id }, { $set: { coverArt } }).orFail();
  },

  /**
   * Delete a featured artist by id by the delete rules (its artists point at
   * no row after), returning the row as it was with the records it named.
   */
  delete: async (id: string): Promise<FeaturedArtist> =>
    runTransaction(async (session) => {
      const row = await readRow(id, session);
      await deleteRecords('featuredArtist', { _id: id }, session);
      return row;
    }),
});
