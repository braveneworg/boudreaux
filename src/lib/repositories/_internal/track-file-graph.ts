/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { projectionOf, toPartialRow, type Row } from '@fakefour/data-models';

import type { DigitalFormatType } from '@/lib/constants/digital-formats';
import { dataModel } from '@/lib/mongoose';

import { digitalFormatFilter } from './digital-format-filter';
import { containsText } from './filter-kit';
import { playableFormatFilter } from './playable-formats';
import { creditedArtists, creditsByRelease } from './release-graph';
import { listedRelease } from './visibility';

// `fileSize` is never read: BigInt breaks JSON serialisation.
const TRACK_FIELDS = [
  'id',
  'trackNumber',
  'title',
  'duration',
  's3Key',
  'fileName',
  'mimeType',
] as const;
const DOWNLOAD_FIELDS = ['id', 'trackNumber', 's3Key', 'fileName'] as const;
const RELEASE_FIELDS = ['id', 'title', 'coverArt', 'publishedAt'] as const;
// The full credit order with each artist's gate fields; the playlist service
// names the album artist through the byline rule, so only a public artist is
// ever named (ADR-0015).
const BYLINE_FIELDS = ['displayName', 'firstName', 'surname', 'publishedOn', 'deletedOn'] as const;

type FileRow = Row<'releaseDigitalFormatFile'>;

/** A format's type and release, as a file carries it. */
type FormatOfFile = Pick<Row<'releaseDigitalFormat'>, 'formatType' | 'releaseId'>;

/** A track file with its format, release and credits, for the playlist service. */
export interface TrackFileWithRelease extends Pick<FileRow, (typeof TRACK_FIELDS)[number]> {
  format: FormatOfFile & {
    release: Pick<Row<'release'>, (typeof RELEASE_FIELDS)[number]> & {
      artistReleases: Array<{ artist: Pick<Row<'artist'>, (typeof BYLINE_FIELDS)[number]> }>;
    };
  };
}

/** A track file as the playlist download route matches it to an item. */
export interface PlaylistDownloadFile extends Pick<FileRow, (typeof DOWNLOAD_FIELDS)[number]> {
  format: FormatOfFile;
}

/** The ids of the listed releases among `releaseIds`. */
const listedAmong = async (releaseIds: readonly string[]): Promise<string[]> => {
  const listed: unknown[] = await dataModel('release').distinct('_id', {
    _id: { $in: releaseIds },
    ...listedRelease.filter,
  });
  return listed.map(String);
};

/** Files read through `TRACK_FIELDS`, each joined to its format, release and credits. */
const withRelease = async (stored: readonly unknown[]): Promise<TrackFileWithRelease[]> => {
  if (stored.length === 0) return [];
  const tracks = stored.map((file) =>
    toPartialRow('releaseDigitalFormatFile', file, [...TRACK_FIELDS, 'formatId'])
  );
  const formatRows = (
    await dataModel('releaseDigitalFormat')
      .find(
        { _id: { $in: tracks.map(({ formatId }) => formatId) } },
        projectionOf(['formatType', 'releaseId'])
      )
      .lean()
  ).map((format) =>
    toPartialRow('releaseDigitalFormat', format, ['id', 'formatType', 'releaseId'])
  );
  const releaseIds = [...new Set(formatRows.map(({ releaseId }) => releaseId))];
  const [releaseRows, credits] = await Promise.all([
    dataModel('release')
      .find({ _id: { $in: releaseIds } }, projectionOf(RELEASE_FIELDS))
      .lean(),
    creditsByRelease(releaseIds, BYLINE_FIELDS),
  ]);
  const releaseById = new Map(
    releaseRows.map((release) => {
      const row = toPartialRow('release', release, RELEASE_FIELDS);
      const artistReleases = creditedArtists(credits, row.id);
      return [row.id, { ...row, artistReleases }];
    })
  );
  const formatById = new Map(formatRows.map((format) => [format.id, format]));
  // A file whose format or release is not stored is left out.
  return tracks.flatMap(({ formatId, ...track }) => {
    const format = formatById.get(formatId);
    const release = format && releaseById.get(format.releaseId);
    if (!format || !release) return [];
    return [
      { ...track, format: { formatType: format.formatType, releaseId: format.releaseId, release } },
    ];
  });
};

/** Track files by id, each joined to its format, release and credits, whatever the release. */
export const tracksWithRelease = async (
  ids: readonly string[]
): Promise<TrackFileWithRelease[]> => {
  if (ids.length === 0) return [];
  const stored = await dataModel('releaseDigitalFormatFile')
    .find({ _id: { $in: ids } }, projectionOf([...TRACK_FIELDS, 'formatId']))
    .sort({ _id: 1 })
    .lean();
  return withRelease(stored);
};

/**
 * The track files among `ids` that anyone may play: on the active MP3 format
 * of a listed release. Any other is left out, so an id someone typed never
 * reaches a file the download gate guards.
 */
export const playableTracks = async (ids: readonly string[]): Promise<TrackFileWithRelease[]> => {
  if (ids.length === 0) return [];
  const stored = await dataModel('releaseDigitalFormatFile')
    .find({ _id: { $in: ids } }, projectionOf([...TRACK_FIELDS, 'formatId']))
    .lean();
  const formats = (
    await dataModel('releaseDigitalFormat')
      .find(
        { _id: { $in: stored.map(({ formatId }) => formatId) }, ...playableFormatFilter },
        { _id: 1, releaseId: 1 }
      )
      .lean()
  ).map((format) => toPartialRow('releaseDigitalFormat', format, ['id', 'releaseId']));
  const listed = new Set(await listedAmong(formats.map(({ releaseId }) => releaseId)));
  const open = new Set(
    formats.filter(({ releaseId }) => listed.has(releaseId)).map(({ id }) => id)
  );
  return withRelease(stored.filter(({ formatId }) => open.has(String(formatId))));
};

/**
 * Track files whose title holds `q` (case-insensitive), on the active MP3
 * format of a listed release, in title order, at most `take` of them.
 */
export const tracksTitled = async (q: string, take: number): Promise<TrackFileWithRelease[]> => {
  const playable = (
    await dataModel('releaseDigitalFormat')
      .find(playableFormatFilter, { _id: 1, releaseId: 1 })
      .lean()
  ).map((format) => toPartialRow('releaseDigitalFormat', format, ['id', 'releaseId']));
  const listed = new Set(
    await listedAmong([...new Set(playable.map(({ releaseId }) => releaseId))])
  );
  const formatIds = playable.filter(({ releaseId }) => listed.has(releaseId)).map(({ id }) => id);
  const stored = await dataModel('releaseDigitalFormatFile')
    .find(
      { title: containsText(q), formatId: { $in: formatIds } },
      projectionOf([...TRACK_FIELDS, 'formatId'])
    )
    .sort({ title: 1, _id: 1 })
    .limit(take)
    .lean();
  return withRelease(stored);
};

/**
 * Every track file of the active `formatType` format on the listed
 * releases among `releaseIds`, for the playlist download route. Not a
 * public read: its downloads go through the download gate.
 */
export const downloadTracksOf = async (
  releaseIds: readonly string[],
  formatType: DigitalFormatType
): Promise<PlaylistDownloadFile[]> => {
  const listed = await listedAmong(releaseIds);
  const formats = (
    await dataModel('releaseDigitalFormat')
      .find(
        { releaseId: { $in: listed }, formatType, ...digitalFormatFilter.active },
        projectionOf(['formatType', 'releaseId'])
      )
      .lean()
  ).map((format) =>
    toPartialRow('releaseDigitalFormat', format, ['id', 'formatType', 'releaseId'])
  );
  const formatById = new Map(formats.map(({ id, ...format }) => [id, format]));
  const stored = await dataModel('releaseDigitalFormatFile')
    .find(
      { formatId: { $in: [...formatById.keys()] } },
      projectionOf([...DOWNLOAD_FIELDS, 'formatId'])
    )
    .lean();
  return stored.flatMap((document) => {
    const { formatId, ...file } = toPartialRow('releaseDigitalFormatFile', document, [
      ...DOWNLOAD_FIELDS,
      'formatId',
    ]);
    const format = formatById.get(formatId);
    return format ? [{ ...file, format }] : [];
  });
};
