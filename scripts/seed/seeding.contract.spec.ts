/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { seedAdmins } from './admins';
import { seedDevelopment } from './development';
import { EVERY_ROW } from '../database/filters';
import { openDatabase } from '../database/open-database';

// The seed replaces every artist, so it gets a database of its own.
const url = new URL(requireContractDatabaseUrl());
url.pathname = `/boudreaux-seed-${randomUUID().slice(0, 8)}`;
const database = openDatabase(url.toString());

const admin = (prefix: string) => ({
  [`${prefix}_FIRST_NAME`]: 'Ada',
  [`${prefix}_LAST_NAME`]: 'Admin',
  [`${prefix}_EMAIL`]: `${prefix.toLowerCase()}@example.com`,
  [`${prefix}_PHONE`]: '+15550000000',
});
const ENVIRONMENT = {
  ...admin('ADMIN'),
  ...admin('SECONDARY_ADMIN'),
  ...admin('TERTIARY_ADMIN'),
};

const counts = async (): Promise<Record<string, number>> => ({
  admins: await database.count('user', { role: 'admin' }),
  artists: await database.count('artist', EVERY_ROW),
  urls: await database.count('url', EVERY_ROW),
  banners: await database.count('bannerNotification', EVERY_ROW),
  formats: await database.count('releaseDigitalFormat', EVERY_ROW),
  videos: await database.count('video', EVERY_ROW),
});

beforeEach(async () => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  await (await database.connection()).dropDatabase();
});

afterAll(async () => {
  await (await database.connection()).dropDatabase();
  await database.close();
});

const seed = async (): Promise<void> =>
  seedDevelopment(database, await seedAdmins(database, ENVIRONMENT));

const storeRelease = () =>
  database.create('release', {
    title: 'First',
    releasedOn: new Date('2024-01-01T00:00:00.000Z'),
    coverArt: 'https://example.com/cover.jpg',
  });

const SEEDED = { admins: 3, artists: 8, urls: 19, banners: 5, formats: 4, videos: 9 };

describe('the development seed (Docker Mongo contract)', () => {
  it('stores the same rows however often it runs', async () => {
    await storeRelease();

    await seed();
    expect(await counts()).toEqual(SEEDED);

    await seed();
    expect(await counts()).toEqual(SEEDED);
  });

  it('leaves the artists alone while one is credited on a release', async () => {
    const { id: releaseId } = await storeRelease();
    const { id: artistId } = await database.create('artist', {
      firstName: 'Kept',
      surname: 'Artist',
      slug: 'kept',
    });
    await database.create('artistRelease', { artistId, releaseId });

    await expect(seed()).rejects.toThrow('Cannot remove artist');

    expect(await database.count('artist', { slug: 'kept' })).toBe(1);
  });

  it('stores no admin when one of them is not named in full', async () => {
    await expect(
      seedAdmins(database, { ...ENVIRONMENT, TERTIARY_ADMIN_PHONE: undefined })
    ).rejects.toThrow('TERTIARY_ADMIN_PHONE');

    expect(await database.count('user', EVERY_ROW)).toBe(0);
  });
});
