/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One bio link as `lean()` reads it and as a caller gets it, and a fake
 * bio link model that answers the repository's reads, for the bio link
 * repository's unit specs.
 */

import { Types } from 'mongoose';

import { fakeModel, fakeQuery } from './fake-data-model';

export const LINK = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60801');
export const ARTIST = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60802');
export const LINK_ID = LINK.toHexString();
export const ARTIST_ID = ARTIST.toHexString();
export const URL = 'https://example.com';

/** The fake bio link model; `useFakeModels({ artistBioLink: links })` installs it. */
export const links = fakeModel();

/** A bio link as `lean()` reads it, with the named fields set. */
export const storedLink = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: LINK,
  artistId: ARTIST,
  label: 'Site',
  url: URL,
  sortOrder: 0,
  ...fields,
});

/** The row a caller gets for {@link storedLink}. */
export const linkRow = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: LINK_ID,
  artistId: ARTIST_ID,
  label: 'Site',
  url: URL,
  kind: null,
  origin: null,
  sortOrder: 0,
  reference: null,
  imageSource: null,
  ...fields,
});

/** Have the next highest-sortOrder read answer `highest`, or no row. */
export const highestSortOrder = (highest: number | null): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(highest === null ? null : { _id: LINK, sortOrder: highest });
  links.findOne.mockReturnValueOnce(query);
  return query;
};

/** Have the next create answer the link stored with `fields`. */
export const createAnswers = (fields: Record<string, unknown>): void => {
  links.create.mockResolvedValueOnce({ toObject: () => storedLink(fields) });
};
