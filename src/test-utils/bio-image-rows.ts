/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One bio image as `lean()` reads it and as a caller gets it, and the fake
 * models the bio image repository reads, for its unit specs.
 */

import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels } from './fake-data-model';

export const IMAGE = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60901');
export const ARTIST = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60902');
export const IMAGE_ID = IMAGE.toHexString();
export const ARTIST_ID = ARTIST.toHexString();
export const URL = 'https://cdn.example/x.webp';
export const AT = new Date('2026-01-01T00:00:00.000Z');

/** The fake bio image and artist models. */
export const images = fakeModel();
export const artists = fakeModel();

/** Install the fakes, every read answering nothing until a case says otherwise. */
export const useBioImageFakes = (): void => {
  useFakeModels({ artistBioImage: images, artist: artists });
  images.find.mockImplementation(() => fakeQuery([]));
  images.findOne.mockImplementation(() => fakeQuery(null));
};

/** A bio image as `lean()` reads it, with the named fields set. */
export const storedImage = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: IMAGE,
  artistId: ARTIST,
  url: URL,
  isPrimary: false,
  sortOrder: 0,
  createdAt: AT,
  ...fields,
});

/** The row a caller gets for {@link storedImage}. */
export const imageRow = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: IMAGE_ID,
  artistId: ARTIST_ID,
  url: URL,
  thumbnailUrl: null,
  title: null,
  attribution: null,
  license: null,
  licenseUrl: null,
  sourceUrl: null,
  originalUrl: null,
  width: null,
  height: null,
  isPrimary: false,
  kind: null,
  alt: null,
  hasFace: null,
  faceScore: null,
  contentHash: null,
  perceptualHash: null,
  origin: null,
  sortOrder: 0,
  displayOrder: null,
  createdAt: AT,
  ...fields,
});

/** Have the next highest-sortOrder read answer `highest`, or no row. */
export const highestSortOrder = (highest: number | null): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(highest === null ? null : { _id: IMAGE, sortOrder: highest });
  images.findOne.mockReturnValueOnce(query);
  return query;
};
