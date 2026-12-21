/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Fixtures for the digital format repository's specs on the fake models. */

export const RELEASE_ID = '507f1f77bcf86cd799439011';
export const FORMAT_ID = '507f1f77bcf86cd799439012';
export const FILE_ID = '507f1f77bcf86cd799439013';
export const STAMP = new Date('2026-04-01T00:00:00.000Z');

/** A digital format document as `lean()` reads it. */
export const storedFormat = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: FORMAT_ID,
  releaseId: RELEASE_ID,
  formatType: 'FLAC',
  s3Key: `releases/${RELEASE_ID}/digital-formats/FLAC/all.zip`,
  fileName: 'all.zip',
  fileSize: BigInt(1_048_576),
  mimeType: 'application/zip',
  trackCount: 0,
  totalFileSize: null,
  checksum: null,
  deletedAt: null,
  uploadedAt: STAMP,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...fields,
});

/** A track file document as `lean()` reads it. */
export const storedFile = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: FILE_ID,
  formatId: FORMAT_ID,
  trackNumber: 1,
  title: null,
  duration: null,
  s3Key: `releases/${RELEASE_ID}/digital-formats/FLAC/tracks/01.flac`,
  fileName: '01.flac',
  fileSize: BigInt(100),
  mimeType: 'audio/flac',
  checksum: null,
  uploadedAt: STAMP,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...fields,
});

/** The row a stored document reads as: its `_id` named `id`. */
export const rowOf = ({ _id, ...fields }: Record<string, unknown>): Record<string, unknown> => ({
  id: _id,
  ...fields,
});
