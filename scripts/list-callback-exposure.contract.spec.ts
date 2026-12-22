/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomInt } from 'node:crypto';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { openDatabase } from './database/open-database';
import { listCallbackExposure } from './list-callback-exposure';

// A window of its own: the rows other specs store are dated outside it.
const FROM = new Date(Date.UTC(1900 + randomInt(50), randomInt(12), 1));
const inside = new Date(FROM.getTime() + 60_000);
const TO = new Date(FROM.getTime() + 120_000);
const before = new Date(FROM.getTime() - 1);

const stamp = `exposure-${FROM.getTime()}-${randomInt(1e6)}`;
const database = openDatabase(requireContractDatabaseUrl());

/** Store an artist, its bio generated then, with images of these origins. */
const artist = async (
  name: string,
  bioGeneratedAt: Date | null,
  images: Array<{ origin: string; createdAt: Date }> = []
): Promise<string> => {
  const { id } = await database.create('artist', {
    firstName: 'Exposure',
    surname: name,
    slug: `${stamp}-${name}`,
    displayName: name,
    bioGeneratedAt,
  });
  await database.createMany(
    'artistBioImage',
    images.map((image) => ({ ...image, artistId: id, url: 'https://example.com/a.jpg' }))
  );
  return id;
};

const ids = { both: '', linkedOnly: '' };

beforeAll(async () => {
  const linked = { origin: 'linked', createdAt: inside };
  ids.both = await artist('b-both', inside, [linked, linked]);
  ids.linkedOnly = await artist('a-linked', before, [linked]);
  await artist('c-outside', before, [
    { origin: 'linked', createdAt: TO },
    { origin: 'custom', createdAt: inside },
  ]);
});

afterAll(async () => {
  await database.purge('artist', { slug: { $regex: `^${stamp}` } });
  await database.close();
});

describe('listCallbackExposure (Docker Mongo contract)', () => {
  it('lists each artist a callback wrote to inside the window once, by slug', async () => {
    expect(await listCallbackExposure(database, { from: FROM, to: TO })).toEqual([
      {
        artistId: ids.linkedOnly,
        slug: `${stamp}-a-linked`,
        displayName: 'a-linked',
        bioGeneratedAt: null,
        linkedImagesInWindow: 1,
      },
      {
        artistId: ids.both,
        slug: `${stamp}-b-both`,
        displayName: 'b-both',
        bioGeneratedAt: inside,
        linkedImagesInWindow: 2,
      },
    ]);
  });
});
