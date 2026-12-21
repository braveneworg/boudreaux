/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';

import { digitalFormatFilter } from './digital-format-where';
import { groupBy } from './group-by';
import { creditsByRelease, firstFilesByFormat } from './release-graph';
import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';

/**
 * The artist fields the collection's byline rule (`withPublicByline`)
 * needs to name only public artists (ADR-0015); the album artist's slug
 * names the release deep link.
 */
const BYLINE_FIELDS = [
  'id',
  'firstName',
  'surname',
  'displayName',
  'slug',
  'publishedOn',
  'deletedOn',
] as const;

const RELEASE_FIELDS = ['id', 'title', 'coverArt'] as const;
const FORMAT_FIELDS = ['id', 'releaseId', 'formatType', 'fileName'] as const;
const DOWNLOAD_FIELDS = ['releaseId', 'downloadCount', 'lastDownloadedAt'] as const;

/** A format the buyer owns, with its first file's key for the listening modal's stream. */
export interface CollectionFormat extends Pick<
  Row<'releaseDigitalFormat'>,
  'formatType' | 'fileName'
> {
  files: Array<Pick<Row<'releaseDigitalFormatFile'>, 'fileName' | 's3Key'>>;
}

/** A purchased release as the collection shows it. */
export interface CollectionRelease extends Pick<Row<'release'>, (typeof RELEASE_FIELDS)[number]> {
  images: Array<Row<'image'>>;
  artistReleases: Array<{ artist: Pick<Row<'artist'>, (typeof BYLINE_FIELDS)[number]> }>;
  digitalFormats: CollectionFormat[];
  releaseDownloads: Array<Pick<Row<'releaseDownload'>, 'downloadCount' | 'lastDownloadedAt'>>;
}

/** A purchase in a buyer's collection, with its release. */
export type CollectionPurchase = Row<'releasePurchase'> & { release: CollectionRelease };

/**
 * Every active format of these releases that holds a file (a track, or a
 * legacy single-file name), each with its first track only, in stored order.
 * The route keeps the keys on the server.
 */
const ownedFormatsByRelease = async (
  releaseIds: readonly string[]
): Promise<Map<string, CollectionFormat[]>> => {
  const stored = await dataModel('releaseDigitalFormat')
    .find(
      { releaseId: { $in: releaseIds }, ...digitalFormatFilter.active },
      projectionOf(FORMAT_FIELDS)
    )
    .sort({ _id: 1 })
    .lean();
  const firstFiles = await firstFilesByFormat(stored.map(({ _id }) => _id));
  const formats = stored.flatMap((document) => {
    const { id, releaseId, formatType, fileName } = toPartialRow(
      'releaseDigitalFormat',
      document,
      FORMAT_FIELDS
    );
    const first = firstFiles.get(id);
    if (!first && fileName === null) return [];
    const files = first ? [{ fileName: first.fileName, s3Key: first.s3Key }] : [];
    return [{ releaseId, format: { formatType, fileName, files } }];
  });
  const byRelease = groupBy(formats, ({ releaseId }) => releaseId);
  return new Map(
    [...byRelease].map(([releaseId, owned]) => [releaseId, owned.map(({ format }) => format)])
  );
};

/** The images of these releases, grouped by release, in stored order as Prisma read them. */
const imagesInStoredOrder = async (
  releaseIds: readonly string[]
): Promise<Map<string, Array<Row<'image'>>>> =>
  groupBy(
    (
      await dataModel('image')
        .find({ releaseId: { $in: releaseIds } })
        .sort({ _id: 1 })
        .lean()
    ).map((image) => toRow('image', image)),
    ({ releaseId }) => releaseId
  );

/** The buyer's throttle rows on these releases, grouped by release. */
const downloadsByRelease = async (
  userId: string,
  releaseIds: readonly string[]
): Promise<Map<string, CollectionRelease['releaseDownloads']>> => {
  const stored = await dataModel('releaseDownload')
    .find({ userId, releaseId: { $in: releaseIds } }, projectionOf(DOWNLOAD_FIELDS))
    .lean();
  const rows = stored.map((row) => toPartialRow('releaseDownload', row, DOWNLOAD_FIELDS));
  const byRelease = groupBy(rows, ({ releaseId }) => releaseId);
  return new Map(
    [...byRelease].map(([releaseId, downloads]) => [
      releaseId,
      downloads.map(({ downloadCount, lastDownloadedAt }) => ({ downloadCount, lastDownloadedAt })),
    ])
  );
};

/**
 * A buyer's purchases, newest first, each with its release: its images, its
 * credits in credit order with each artist's byline fields, every active
 * format holding a file with its first track, and the buyer's own download
 * row. A purchase whose release is not stored is left out, where Prisma
 * failed the whole read.
 */
export const collectionOf = async (userId: string): Promise<CollectionPurchase[]> => {
  const purchases = (
    await dataModel('releasePurchase').find({ userId }).sort({ purchasedAt: -1, _id: -1 }).lean()
  ).map((purchase) => toRow('releasePurchase', purchase));
  if (purchases.length === 0) return [];
  const releaseIds = [...new Set(purchases.map(({ releaseId }) => releaseId))];
  const [releases, images, credits, formats, downloads] = await Promise.all([
    dataModel('release')
      .find({ _id: { $in: releaseIds } }, projectionOf(RELEASE_FIELDS))
      .lean(),
    imagesInStoredOrder(releaseIds),
    creditsByRelease(releaseIds, BYLINE_FIELDS),
    ownedFormatsByRelease(releaseIds),
    downloadsByRelease(userId, releaseIds),
  ]);
  const releaseById = new Map(
    releases.map((release) => {
      const row = toPartialRow('release', release, RELEASE_FIELDS);
      return [row.id, row];
    })
  );
  return purchases.flatMap((purchase) => {
    const release = releaseById.get(purchase.releaseId);
    if (!release) return [];
    const { id } = release;
    return [
      {
        ...purchase,
        release: {
          ...release,
          images: images.get(id) ?? [],
          artistReleases: (credits.get(id) ?? []).map(({ artist }) => ({ artist })),
          digitalFormats: formats.get(id) ?? [],
          releaseDownloads: downloads.get(id) ?? [],
        },
      },
    ];
  });
};
