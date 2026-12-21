/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels, type ChainedCall } from './fake-data-model';

import type { Mock } from 'vitest';

/** Fixtures for the release repository's specs on the fake models. */

/** Every model the release repository reads or writes. */
export const fakes = {
  release: fakeModel(),
  artistRelease: fakeModel(),
  artist: fakeModel(),
  artistMember: fakeModel(),
  artistBioImage: fakeModel(),
  image: fakeModel(),
  releaseDigitalFormat: fakeModel(),
  releaseDigitalFormatFile: fakeModel(),
  releaseUrl: fakeModel(),
  url: fakeModel(),
  releasePurchase: fakeModel(),
  releaseDownload: fakeModel(),
  downloadEvent: fakeModel(),
  featuredArtist: fakeModel(),
};

export const RELEASE_ID = '507f1f77bcf86cd799439021';
export const AT = new Date('2026-04-01T00:00:00.000Z');

/** Have every call of `method` answer `result`, until the next `useReleaseFakes`. */
export const answers = (method: Mock, result: unknown): void => {
  method.mockImplementation(() => fakeQuery(result));
};

/** The calls chained on the query `method` handed out, the first one's by default. */
export const chainOf = (method: Mock, call = 0): ChainedCall[] =>
  method.mock.results.at(call)?.value.chain;

/** Use the fakes, every one an empty collection. */
export const useReleaseFakes = (): void => {
  useFakeModels(fakes);
  for (const fake of Object.values(fakes)) {
    answers(fake.find, []);
    answers(fake.distinct, []);
    answers(fake.aggregate, []);
    answers(fake.findOne, null);
    answers(fake.exists, null);
    answers(fake.countDocuments, 0);
    answers(fake.deleteMany, { deletedCount: 0 });
    answers(fake.updateMany, { modifiedCount: 0 });
    answers(fake.updateOne, { matchedCount: 1 });
    answers(fake.insertMany, []);
  }
};

/** A release document as `lean()` reads it. */
export const storedRelease = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: RELEASE_ID,
  title: 'Test Album',
  releasedOn: AT,
  coverArt: 'c.webp',
  formats: ['DIGITAL'],
  publishedAt: AT,
  createdAt: AT,
  updatedAt: AT,
  ...fields,
});

/** Store a credit of each artist on the release, in this order, with the artists. */
export const creditsStored = (...artists: Array<Record<string, unknown>>): void => {
  answers(
    fakes.artistRelease.find,
    artists.map(({ _id }, position) => ({
      _id: `credit-${position}`,
      artistId: _id,
      releaseId: RELEASE_ID,
      position,
    }))
  );
  answers(fakes.artist.find, artists);
};

/** Store one of each relation on the release: two images, a format with a track, and a link. */
export const relationsStored = (): void => {
  answers(fakes.image.find, [
    { _id: 'image-1', releaseId: RELEASE_ID, src: '1.webp', altText: 'One', sortOrder: 1 },
    { _id: 'image-2', releaseId: RELEASE_ID, src: '2.webp', altText: null, sortOrder: 2 },
  ]);
  answers(fakes.releaseDigitalFormat.find, [
    { _id: 'format-1', releaseId: RELEASE_ID, formatType: 'MP3_320KBPS' },
  ]);
  const track = { _id: 'file-1', formatId: 'format-1', trackNumber: 1, s3Key: 'k/1.mp3' };
  answers(fakes.releaseDigitalFormatFile.find, [track]);
  answers(fakes.releaseDigitalFormatFile.aggregate, [{ first: track }]);
  answers(fakes.releaseUrl.find, [{ _id: 'link-1', releaseId: RELEASE_ID, urlId: 'url-1' }]);
  answers(fakes.url.find, [{ _id: 'url-1', platform: 'BANDCAMP', url: 'https://example.com' }]);
};
