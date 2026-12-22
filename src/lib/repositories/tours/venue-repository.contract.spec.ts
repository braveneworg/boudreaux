/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VenueRepository } from './venue-repository';

// Contract: the venue reads and writes on a real MongoDB. A search is
// case-insensitive text over name, address and city; a city matches whole.
// The delete has a contract of its own (`venue-delete.contract.spec.ts`).
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const word = randomUUID();
const { seed, removeSeeded } = sampleSeeder(prefix);
const admin = new ObjectId().toHexString();
const FUTURE = new Date('2099-01-01T00:00:00.000Z');
const ids: Record<string, string> = {};

const namesOf = (venues: Array<{ name: string }>): string[] => venues.map(({ name }) => name);

beforeAll(async () => {
  ids.byName = await seed('venue', { name: `${prefix}B ${word}`, city: `${word} Falls` });
  ids.byAddress = await seed('venue', {
    name: `${prefix}A`,
    address: `1 ${word.toUpperCase()} St`,
    city: `${word}-town`,
  });
  ids.byCity = await seed('venue', { name: `${prefix}C`, city: `North ${word}` });
  // Stored first, and last by the name index: capitals sort before small letters.
  ids.first = await seed('venue', { name: `${prefix}twice` });
  await seed('venue', { name: `${prefix}TWICE`, city: 'Elsewhere' });
  ids.newest = await seed('venue', { name: `${prefix}newest`, createdAt: FUTURE });
  ids.edited = await seed('venue', { name: `${prefix}edited`, notes: 'kept', capacity: 9 });
});

afterAll(async () => {
  await deleteRows('venue', { name: { startsWith: prefix } });
  await removeSeeded();
});

describe('VenueRepository reads (Docker Mongo contract)', () => {
  it('searches name, address and city whatever the case, in name order', async () => {
    const found = await VenueRepository.findAll({ search: word });

    expect(namesOf(found)).toEqual([`${prefix}A`, `${prefix}B ${word}`, `${prefix}C`]);
    expect(await VenueRepository.count({ search: word })).toBe(3);
  });

  it('pages a search, and ignores a limit given without a page', async () => {
    expect([
      namesOf(await VenueRepository.findAll({ search: word, page: 2, limit: 2 })),
      namesOf(await VenueRepository.findAll({ search: word, limit: 1 })),
    ]).toEqual([[`${prefix}C`], [`${prefix}A`, `${prefix}B ${word}`, `${prefix}C`]]);
  });

  it('matches a city whole, whatever the case, beside a search', async () => {
    const city = `${word.toUpperCase()}-TOWN`;

    expect([
      namesOf(await VenueRepository.findAll({ city })),
      await VenueRepository.count({ city: word }),
      await VenueRepository.count({ search: 'C', city }),
    ]).toEqual([[`${prefix}A`], 0, 1]);
  });

  it('finds a venue by its whole name, whatever the case, and by id', async () => {
    const [byName] = await VenueRepository.findByName(`${prefix}b ${word}`.toUpperCase());

    expect([byName?.id, await VenueRepository.findByName(`${prefix}B`)]).toEqual([ids.byName, []]);
    expect(await VenueRepository.findById(ids.byName)).toEqual(byName);
    expect(await VenueRepository.findById(admin)).toBeNull();
  });

  it('finds the venue stored first of those with the same name', async () => {
    expect(await VenueRepository.findByName(`${prefix}twice`)).toMatchObject([{ id: ids.first }]);
  });

  it('lists the venues created last first', async () => {
    const [newest] = await VenueRepository.findRecent(1);

    expect(newest?.id).toBe(ids.newest);
  });
});

describe('VenueRepository writes (Docker Mongo contract)', () => {
  it('creates a venue, answering every field, unset ones as null', async () => {
    const created = await VenueRepository.create({
      name: `${prefix}created`,
      city: 'Oakland',
      state: undefined,
      notes: null,
      capacity: 250,
      createdBy: admin,
    });

    expect(created).toEqual({
      id: expect.any(String),
      name: `${prefix}created`,
      address: null,
      city: 'Oakland',
      state: null,
      postalCode: null,
      country: null,
      capacity: 250,
      notes: null,
      timeZone: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      createdBy: admin,
      updatedBy: null,
    });
    expect(await VenueRepository.findById(created.id)).toEqual(created);
  });

  it('updates the fields given, leaving an undefined one, and stamps the admin', async () => {
    const before = await VenueRepository.findById(ids.edited);
    const updated = await VenueRepository.update(
      ids.edited,
      { city: 'Berkeley', notes: undefined, capacity: null },
      admin
    );

    expect(updated).toEqual({
      ...before,
      city: 'Berkeley',
      capacity: null,
      updatedBy: admin,
      updatedAt: expect.any(Date),
    });
    expect([updated.notes, undefinedPaths(updated)]).toEqual(['kept', []]);
    expect(updated.updatedAt.getTime()).toBeGreaterThan(before?.updatedAt.getTime() ?? Infinity);
  });

  it('refuses to update or delete a venue that is not stored', async () => {
    const missing = new ObjectId().toHexString();

    await expect(VenueRepository.update(missing, { city: 'x' }, admin)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(VenueRepository.delete(missing)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
