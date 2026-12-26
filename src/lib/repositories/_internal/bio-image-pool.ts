/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a new bio image stores, and where it goes in its artist's pool: the
 * fields a single upload writes, the fields an images-from-links batch
 * writes, the next `sortOrder` after the artist's highest, and the pool read.
 */

import { projectionOf, toPartialRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type { CreateArtistBioImageData } from '@/lib/types/domain/artist';

/** The fields a single upload or curated addition stores. */
export const uploadedImage = (
  data: CreateArtistBioImageData,
  sortOrder: number
): Record<string, unknown> => ({
  artistId: data.artistId,
  url: data.url,
  thumbnailUrl: data.thumbnailUrl,
  title: data.title,
  attribution: data.attribution,
  license: data.license,
  licenseUrl: data.licenseUrl,
  sourceUrl: data.sourceUrl,
  originalUrl: data.originalUrl,
  width: data.width,
  height: data.height,
  isPrimary: data.isPrimary ?? false,
  kind: data.kind,
  alt: data.alt,
  // A row a human adds is custom, so a regeneration keeps it
  // (see `replaceBioContent`).
  origin: data.origin ?? 'custom',
  sortOrder,
});

/** The fields a batch row stores: an upload's, and its face and hash fields, null when unknown. */
export const batchImage = (
  data: CreateArtistBioImageData,
  sortOrder: number
): Record<string, unknown> => ({
  ...uploadedImage(data, sortOrder),
  hasFace: data.hasFace ?? null,
  faceScore: data.faceScore ?? null,
  contentHash: data.contentHash ?? null,
  perceptualHash: data.perceptualHash ?? null,
});

/** The sortOrder after the artist's highest, or 0 when the artist has no images yet. */
export const nextImageSortOrder = async (artistId: string): Promise<number> => {
  const highest = await dataModel('artistBioImage')
    .findOne({ artistId }, projectionOf(['id', 'sortOrder']))
    .sort({ sortOrder: -1 })
    .lean();
  return highest ? toPartialRow('artistBioImage', highest, ['sortOrder']).sortOrder + 1 : 0;
};

/** The bio images `filter` matches, reading only `fields`. */
export const poolOf = async <F extends keyof Row<'artistBioImage'> & string>(
  filter: object,
  fields: readonly F[]
): Promise<Array<Pick<Row<'artistBioImage'>, F>>> =>
  (await dataModel('artistBioImage').find(filter, projectionOf(fields)).lean()).map((image) =>
    toPartialRow('artistBioImage', image, fields)
  );
