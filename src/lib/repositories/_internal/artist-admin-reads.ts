/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The artist reads the admin and the find-or-create-by-name flow make: the
 * listing and its count, the vocabulary source, and the reads by id and by
 * name. None of them is public: the soft-deleted are left out where a
 * caller must never see them, and the listing shows them when asked.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  Artist,
  ArtistDetail,
  ArtistListFilters,
  ArtistListItem,
  ArtistNameRecord,
  ArtistVocabularyField,
} from '@/lib/types/domain/artist';
import { tokenizeSearchQuery } from '@/lib/utils/tokenize-search-query';

import { withAdminRelations } from './artist-admin-relations';
import { artistFilter } from './artist-filter';
import { bioImageFilter } from './bio-media-filter';
import { containsText, equalsText, isPresent } from './filter-kit';
import { runQuery } from './map-mongo-error';
import { projectionOf, toPartialRow, toRow } from './stored-rows';

/**
 * The keys a typed artist name is looked up by. An empty or absent slug,
 * display name or first name skips its step.
 */
export interface ArtistNameKeys {
  slug?: string;
  displayName?: string;
  firstName?: string;
  /** Compared with `firstName`; absent reads as the empty surname of a one-word name. */
  surname?: string;
}

/** Count filters for the admin dashboard. */
export interface ArtistCountFilters {
  published?: boolean;
}

const NAME_FIELDS = ['id', 'displayName', 'firstName', 'surname'] as const;

/** Every part `getArtistDisplayName` composes a name from, plus the slug. */
const SEARCHED_NAME_FIELDS = [
  'firstName',
  'middleName',
  'surname',
  'displayName',
  'title',
  'suffix',
  'slug',
] as const;

/**
 * The clauses one search token may match among an artist's name fields, so a
 * name typed (or picked) as it is displayed always finds its artist.
 */
export const nameFieldFilters = (token: string): object[] =>
  SEARCHED_NAME_FIELDS.map((field) => ({ [field]: containsText(token) }));

/**
 * One `$or` per search token, to be ANDed: every token must match some
 * field, but different tokens may match different fields ("john smith" →
 * firstName + surname). Empty when the search holds nothing searchable.
 */
export const tokenSearch = (search: string, clausesFor: (token: string) => object[]): object[] =>
  tokenizeSearchQuery(search).map((token) => ({ $or: clausesFor(token) }));

/** The admin "published?" tri-state: published, never published, or no clause. */
const publishedClauses = (published: boolean | undefined): object[] => {
  if (published === undefined) return [];
  return [published ? isPresent('publishedOn') : artistFilter.unpublished];
};

/** The admin listing's filter: not deleted unless asked, publication, search. */
const listFilter = ({ search, published, deleted }: ArtistListFilters): object => {
  const clauses = [
    ...(deleted ? [] : [artistFilter.notDeleted]),
    ...publishedClauses(published),
    ...(search ? tokenSearch(search, nameFieldFilters) : []),
  ];
  return clauses.length > 0 ? { $and: clauses } : {};
};

/** The name lookup's filters, in the order tried: slug, display name, first name + surname. */
const nameKeyFilters = ({
  slug,
  displayName,
  firstName,
  surname = '',
}: ArtistNameKeys): object[] => [
  ...(slug ? [{ slug }] : []),
  ...(displayName ? [{ displayName: equalsText(displayName) }] : []),
  ...(firstName ? [{ firstName: equalsText(firstName), surname: equalsText(surname) }] : []),
];

/**
 * Reads the vocabulary column back off a row. An exhaustive switch, so adding
 * a field to `ArtistVocabularyField` fails to compile here.
 */
const vocabularyOf = (
  field: ArtistVocabularyField,
  row: { genres: string | null; tags: string | null }
): string | null => {
  switch (field) {
    case 'genres':
      return row.genres;
    case 'tags':
      return row.tags;
  }
};

/** Whether each artist has a chosen display image (ADR-0019). */
const withChosenFlag = async (artists: Artist[]): Promise<ArtistListItem[]> => {
  const chosen = await dataModel('artistBioImage').distinct('artistId', {
    artistId: { $in: artists.map(({ id }) => id) },
    ...bioImageFilter.chosen,
  });
  const withImage = new Set(chosen.map(String));
  return artists.map((artist) => ({ ...artist, hasDisplayImage: withImage.has(artist.id) }));
};

export const artistAdminReads = {
  /**
   * Every non-empty value of one vocabulary column across all non-deleted
   * artists, raw and un-split. Published and unpublished artists both count:
   * the suggestions serve the admin form.
   */
  listVocabularySource: async (field: ArtistVocabularyField): Promise<string[]> =>
    runQuery(async () => {
      const fields = ['genres', 'tags'] as const;
      const rows = await dataModel('artist')
        .find(artistFilter.notDeleted, projectionOf([field]))
        .lean();
      return rows
        .map((row) => vocabularyOf(field, toPartialRow('artist', row, fields)) ?? '')
        .filter(Boolean);
    }),

  /** An artist by id, scalars only: `ArtistDetail`, not the admin `Artist`. */
  findById: async (id: string): Promise<ArtistDetail | null> =>
    runQuery(async () => {
      const artist = await dataModel('artist').findById(id).lean();
      return artist ? toRow('artist', artist) : null;
    }),

  /** One page of the admin listing: the admin payload plus the display-image flag. */
  findMany: async (filters: ArtistListFilters): Promise<ArtistListItem[]> =>
    runQuery(async () => {
      const { skip = 0, take = 50 } = filters;
      const rows = await dataModel('artist')
        .find(listFilter(filters))
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(take)
        .lean();
      return withChosenFlag(await withAdminRelations(rows.map((row) => toRow('artist', row))));
    }),

  /** How many artists the admin listing holds for a publication filter; never the soft-deleted. */
  count: async ({ published }: ArtistCountFilters = {}): Promise<number> =>
    runQuery(async () => dataModel('artist').countDocuments(listFilter({ published }))),

  /** Whether an artist has the id, read through its id alone. */
  existsById: async (artistId: string): Promise<boolean> =>
    runQuery(
      async () => (await dataModel('artist').findById(artistId, { _id: 1 }).lean()) !== null
    ),

  /** An artist's name projection by id, or null. */
  findNameById: async (artistId: string): Promise<ArtistNameRecord | null> =>
    runQuery(async () => {
      const artist = await dataModel('artist').findById(artistId, projectionOf(NAME_FIELDS)).lean();
      return artist ? toPartialRow('artist', artist, NAME_FIELDS) : null;
    }),

  /**
   * The first non-deleted artist a key matches, tried in order — the slug
   * (unique), then the display name, then first name + surname, the last two
   * case-insensitive — as its name projection, or null. A name lookup must
   * never hand back an artist that stays hidden (ADR-0015).
   */
  findByNameKeys: async (keys: ArtistNameKeys): Promise<ArtistNameRecord | null> =>
    runQuery(async () => {
      for (const filter of nameKeyFilters(keys)) {
        const match = await dataModel('artist')
          .findOne({ ...filter, ...artistFilter.notDeleted }, projectionOf(NAME_FIELDS))
          .lean();
        if (match) return toPartialRow('artist', match, NAME_FIELDS);
      }
      return null;
    }),
};
