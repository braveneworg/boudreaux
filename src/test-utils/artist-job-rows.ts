/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fake models an artist's job methods read and write, for their unit
 * specs: the artist, its bio images and its bio links.
 */

import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels, type FakeQuery } from './fake-data-model';

export const ARTIST = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60a01');
export const ARTIST_ID = ARTIST.toHexString();
export const NOW = new Date('2026-10-03T12:00:00.000Z');

export const artists = fakeModel();
export const bioImages = fakeModel();
export const bioLinks = fakeModel();

/** Install the fakes: every write matches one artist, every read answers nothing. */
export const useArtistJobFakes = (): void => {
  useFakeModels({ artist: artists, artistBioImage: bioImages, artistBioLink: bioLinks });
  artists.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  artists.findById.mockImplementation(() => fakeQuery(null));
  bioImages.find.mockImplementation(() => fakeQuery([]));
  bioLinks.find.mockImplementation(() => fakeQuery([]));
};

/** The one artist write made: its filter and its update. */
export const artistWrites = (): unknown[][] => artists.updateOne.mock.calls;

/** Have the next conditional write match `matched` artists, and return its query. */
export const conditionalWriteMatches = (matched: number): FakeQuery => {
  const query = fakeQuery({ matchedCount: matched });
  artists.updateOne.mockReturnValueOnce(query);
  return query;
};

/** Have the next artist read answer this stored artist, and return its query. */
export const artistReads = (stored: Record<string, unknown> | null): FakeQuery => {
  const query = fakeQuery(stored === null ? null : { _id: ARTIST, ...stored });
  artists.findById.mockReturnValueOnce(query);
  return query;
};
