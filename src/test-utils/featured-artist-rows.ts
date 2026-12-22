/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Featured rows as `lean()` reads them and as a caller gets them, and the
 * fake models the featured artist repository reads, for its unit specs.
 */

import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels, type FakeModel } from './fake-data-model';

/** An ObjectId whose hex text ends in `n`. */
export const oid = (n: number): Types.ObjectId =>
  new Types.ObjectId(n.toString(16).padStart(24, '0'));

/** The hex text of {@link oid}. */
export const hex = (n: number): string => oid(n).toHexString();

export const ROW = 1;
export const AT = new Date('2026-01-01T00:00:00.000Z');

/** The fakes, one per model the repository and the delete function read. */
export const fakes = {
  featuredArtist: fakeModel(),
  artist: fakeModel(),
  artistBioImage: fakeModel(),
  artistFeaturedArtist: fakeModel(),
  releaseDigitalFormat: fakeModel(),
  releaseDigitalFormatFile: fakeModel(),
  release: fakeModel(),
  image: fakeModel(),
} satisfies Record<string, FakeModel>;

/** Install the fakes, every read answering nothing until a case says otherwise. */
export const useFeaturedFakes = (): void => {
  useFakeModels(fakes);
  for (const model of Object.values(fakes)) {
    model.find.mockImplementation(() => fakeQuery([]));
    model.countDocuments.mockImplementation(() => fakeQuery(0));
  }
};

/** A featured row as `lean()` reads it, with the named fields set. */
export const storedRow = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: oid(ROW),
  featuredOn: AT,
  createdAt: AT,
  updatedAt: AT,
  position: 0,
  ...fields,
});

/** The row a caller gets for {@link storedRow}, naming no records. */
export const rowOf = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: hex(ROW),
  displayName: null,
  featuredOn: AT,
  featuredUntil: null,
  digitalFormatId: null,
  createdAt: AT,
  updatedAt: AT,
  publishedOn: null,
  position: 0,
  description: null,
  coverArt: null,
  featuredTrackNumber: null,
  releaseId: null,
  artists: [],
  digitalFormat: null,
  release: null,
  ...fields,
});
