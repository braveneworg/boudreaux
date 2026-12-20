/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The records a featured row names, read with Mongoose: its artists (the
 * artists whose `featuredArtistId` points at it) with their display-image
 * candidates, its digital format with the files in track order, and its
 * release with the release's images. Each relation is one read by id for
 * every row at once. The public read's artist-visibility check of the rows
 * lives here too, since it reads the same artists.
 */

import { dataModel } from '@/lib/mongoose';
import type {
  FeaturedArtist,
  FeaturedArtistArtist,
  FeaturedArtistRelease,
  FeaturedArtistScalars,
} from '@/lib/types/domain/featured-artist';
import type { ReleaseDigitalFormatRecord } from '@/lib/types/domain/release';

import { bioImageFilter } from './bio-media-where';
import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';
import { publicArtist } from './visibility';

import type { AssertExact } from './drift';

// Drift guards: fail typecheck if the domain types diverge from the stored rows.
type _ScalarsDrift = AssertExact<FeaturedArtistScalars, Row<'featuredArtist'>>;
const _scalarsDrift: _ScalarsDrift = true;
type _FormatDrift = AssertExact<
  ReleaseDigitalFormatRecord,
  Row<'releaseDigitalFormat'> & { files: Array<Row<'releaseDigitalFormatFile'>> }
>;
const _formatDrift: _FormatDrift = true;

const VISIBILITY_FIELDS = ['id', 'featuredArtistId', 'publishedOn', 'deletedOn'] as const;
const ARTIST_FIELDS = [
  'id',
  'displayName',
  'firstName',
  'surname',
  'slug',
  'featuredArtistId',
] as const;
const IMAGE_FIELDS = ['id', 'artistId', 'url', 'alt', 'isPrimary', 'displayOrder'] as const;
const RELEASE_FIELDS = ['id', 'title', 'coverArt', 'releasedOn'] as const;
const RELEASE_IMAGE_FIELDS = ['id', 'releaseId', 'src'] as const;

/** Group `items` by the key each one gives, keeping their order. */
const groupBy = <T>(items: readonly T[], keyOf: (item: T) => string | null): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
};

/** The ids among `ids` that are set. */
const present = (ids: ReadonlyArray<string | null>): string[] =>
  ids.filter((id): id is string => id !== null);

/** Each row's artists that `artistFilter` matches, with their display-image candidates. */
const artistsByRow = async (
  rowIds: string[],
  artistFilter: object
): Promise<Map<string, FeaturedArtistArtist[]>> => {
  const artists = (
    await dataModel('artist')
      .find({ featuredArtistId: { $in: rowIds }, ...artistFilter }, projectionOf(ARTIST_FIELDS))
      .lean()
  ).map((artist) => toPartialRow('artist', artist, ARTIST_FIELDS));
  const images = groupBy(
    (
      await dataModel('artistBioImage')
        .find(
          { artistId: { $in: artists.map(({ id }) => id) }, ...bioImageFilter.displayCandidate },
          projectionOf(IMAGE_FIELDS)
        )
        .sort({ sortOrder: 1 })
        .lean()
    ).map((image) => toPartialRow('artistBioImage', image, IMAGE_FIELDS)),
    ({ artistId }) => artistId
  );
  const named = artists.map(({ featuredArtistId, ...artist }) => ({
    featuredArtistId,
    artist: {
      ...artist,
      bioImages: (images.get(artist.id) ?? []).map(({ url, alt, isPrimary, displayOrder }) => ({
        url,
        alt,
        isPrimary,
        displayOrder,
      })),
    },
  }));
  const byRow = groupBy(named, ({ featuredArtistId }) => featuredArtistId);
  return new Map(
    [...byRow].map(([rowId, entries]) => [rowId, entries.map(({ artist }) => artist)])
  );
};

/** The digital formats with these ids, each with its files in track order. */
const formatsById = async (ids: string[]): Promise<Map<string, ReleaseDigitalFormatRecord>> => {
  const [formats, files] = await Promise.all([
    dataModel('releaseDigitalFormat')
      .find({ _id: { $in: ids } })
      .lean(),
    dataModel('releaseDigitalFormatFile')
      .find({ formatId: { $in: ids } })
      .sort({ trackNumber: 1 })
      .lean(),
  ]);
  const filesByFormat = groupBy(
    files.map((file) => toRow('releaseDigitalFormatFile', file)),
    ({ formatId }) => formatId
  );
  return new Map(
    formats.map((stored) => {
      const format = toRow('releaseDigitalFormat', stored);
      return [format.id, { ...format, files: filesByFormat.get(format.id) ?? [] }];
    })
  );
};

/** The releases with these ids, each with the `src` of its images. */
const releasesById = async (ids: string[]): Promise<Map<string, FeaturedArtistRelease>> => {
  const [releases, images] = await Promise.all([
    dataModel('release')
      .find({ _id: { $in: ids } }, projectionOf(RELEASE_FIELDS))
      .lean(),
    dataModel('image')
      .find({ releaseId: { $in: ids } }, projectionOf(RELEASE_IMAGE_FIELDS))
      .lean(),
  ]);
  const imagesByRelease = groupBy(
    images.map((image) => toPartialRow('image', image, RELEASE_IMAGE_FIELDS)),
    ({ releaseId }) => releaseId
  );
  return new Map(
    releases.map((stored) => {
      const release = toPartialRow('release', stored, RELEASE_FIELDS);
      const ownImages = imagesByRelease.get(release.id) ?? [];
      return [release.id, { ...release, images: ownImages.map(({ src }) => ({ src })) }];
    })
  );
};

/**
 * The rows the public may see as far as their artists go: a row that names
 * no artist, or at least one public artist (ADR-0015). Read over the
 * published rows in the window, which an admin curates and keeps few, so the
 * `take` is applied after this and no `$lookup` is needed.
 */
export const withoutHiddenOnlyArtists = async (
  rows: Array<Row<'featuredArtist'>>
): Promise<Array<Row<'featuredArtist'>>> => {
  const artists = (
    await dataModel('artist')
      .find(
        { featuredArtistId: { $in: rows.map(({ id }) => id) } },
        projectionOf(VISIBILITY_FIELDS)
      )
      .lean()
  ).map((artist) => toPartialRow('artist', artist, VISIBILITY_FIELDS));
  const named = new Set(artists.map(({ featuredArtistId }) => featuredArtistId));
  const shown = new Set(
    artists.filter(publicArtist.matches).map(({ featuredArtistId }) => featuredArtistId)
  );
  return rows.filter(({ id }) => !named.has(id) || shown.has(id));
};

/** Read the records `rows` name, and answer how to attach them to one row. */
const relationsOf = async (
  rows: ReadonlyArray<Row<'featuredArtist'>>,
  artistFilter: object
): Promise<(row: Row<'featuredArtist'>) => FeaturedArtist> => {
  const [artists, formats, releases] = await Promise.all([
    artistsByRow(
      rows.map(({ id }) => id),
      artistFilter
    ),
    formatsById(present(rows.map(({ digitalFormatId }) => digitalFormatId))),
    releasesById(present(rows.map(({ releaseId }) => releaseId))),
  ]);
  return (row) => ({
    ...row,
    artists: artists.get(row.id) ?? [],
    digitalFormat: (row.digitalFormatId && formats.get(row.digitalFormatId)) || null,
    release: (row.releaseId && releases.get(row.releaseId)) || null,
  });
};

/**
 * The rows with the records each one names. `artistFilter` narrows the
 * artists: a public read passes `publicArtist.filter`, an admin read nothing.
 */
export const withRelations = async (
  rows: ReadonlyArray<Row<'featuredArtist'>>,
  artistFilter: object = {}
): Promise<FeaturedArtist[]> => rows.map(await relationsOf(rows, artistFilter));

/** One row with the records it names, every artist included. */
export const oneWithRelations = async (row: Row<'featuredArtist'>): Promise<FeaturedArtist> =>
  (await relationsOf([row], {}))(row);
