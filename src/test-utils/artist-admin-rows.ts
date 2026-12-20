/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fake models the artist admin reads use, for their unit specs, and one
 * artist as `lean()` reads it and as the admin gets it.
 */

import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels, type FakeQuery } from './fake-data-model';

export const ARTIST = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60b01');
export const ARTIST_ID = ARTIST.toHexString();
export const AT = new Date('2026-01-01T00:00:00.000Z');

export const artists = fakeModel();
export const labels = fakeModel();
export const urls = fakeModel();
export const credits = fakeModel();
export const releases = fakeModel();
export const bioImages = fakeModel();

/** Install the fakes, every read answering nothing until a case says otherwise. */
export const useArtistAdminFakes = (): void => {
  useFakeModels({
    artist: artists,
    artistLabel: labels,
    url: urls,
    artistRelease: credits,
    release: releases,
    artistBioImage: bioImages,
  });
  for (const model of [artists, labels, urls, credits, releases]) {
    model.find.mockImplementation(() => fakeQuery([]));
  }
  artists.findById.mockImplementation(() => fakeQuery(null));
  artists.findOne.mockImplementation(() => fakeQuery(null));
  bioImages.distinct.mockImplementation(() => fakeQuery([]));
};

/** An artist as `lean()` reads it, with the named fields set. */
export const storedArtist = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: ARTIST,
  firstName: 'David',
  surname: 'Ramos',
  slug: 'ceschi',
  createdAt: AT,
  ...fields,
});

/** Have the next artist listing read answer these artists, and return its query. */
export const artistsRead = (...stored: Array<Record<string, unknown>>): FakeQuery => {
  const query = fakeQuery(stored);
  artists.find.mockReturnValueOnce(query);
  return query;
};

/** The filter the one artist listing read was given. */
export const listingFilter = (): unknown => artists.find.mock.calls[0]?.[0];
