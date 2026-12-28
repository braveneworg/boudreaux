/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { UserRepository } from './user-repository';

// Contract: what the admins' list of users reads on a real MongoDB. Every
// search here holds this run's prefix, so it finds this spec's users and no
// others. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const AT = new Date('2026-01-01T00:00:00.000Z');
const FAN = { email: `${prefix}Fan.One@example.com`, username: `${prefix}fan_one` };

// In the order stored: the list answers them the other way round.
const ids = { first: '', fan: '', admin: '', banned: '', last: '' };

const idsOf = async (rows: Promise<Array<{ id: string }>>): Promise<string[]> =>
  (await rows).map(({ id }) => id);

// Every row is seeded here: the tests run shuffled and only read.
beforeAll(async () => {
  ids.first = await seed('user', {});
  ids.fan = await seed('user', { ...FAN, createdAt: AT });
  ids.admin = await seed('user', { role: 'admin' });
  ids.banned = await seed('user', { banned: true });
  ids.last = await seed('user', { username: undefined });
});

afterAll(removeSeeded);

describe('UserRepository.findPage (Docker Mongo contract)', () => {
  it('answers the users a search finds, the last stored first', async () => {
    expect(await idsOf(UserRepository.findPage({ search: prefix, skip: 0, take: 10 }))).toEqual([
      ids.last,
      ids.banned,
      ids.admin,
      ids.fan,
      ids.first,
    ]);
  });

  it('answers a page from where it starts, no longer than asked', async () => {
    expect([
      await idsOf(UserRepository.findPage({ search: prefix, skip: 0, take: 2 })),
      await idsOf(UserRepository.findPage({ search: prefix, skip: 2, take: 2 })),
      await idsOf(UserRepository.findPage({ search: prefix, skip: 4, take: 2 })),
      await idsOf(UserRepository.findPage({ search: prefix, skip: 6, take: 2 })),
    ]).toEqual([[ids.last, ids.banned], [ids.admin, ids.fan], [ids.first], []]);
  });

  it.each([
    ['part of an email, whatever the case', `${prefix}fan.one@EXAMPLE`],
    ['part of a username, whatever the case', `${prefix}FAN_`],
  ])('finds a user by %s', async (_, search) => {
    expect(await idsOf(UserRepository.findPage({ search, skip: 0, take: 10 }))).toEqual([ids.fan]);
  });

  it('reads a dot in the search as a dot: no other character stands for it', async () => {
    expect(
      await UserRepository.findPage({ search: `${prefix}fan.one`, skip: 0, take: 10 })
    ).toEqual([expect.objectContaining({ id: ids.fan })]);
    expect(
      await UserRepository.findPage({ search: `${prefix}fan.o.e`, skip: 0, take: 10 })
    ).toEqual([]);
  });

  it('answers what the list shows of a user, and nothing else of theirs', async () => {
    expect(await UserRepository.findPage({ search: FAN.username, skip: 0, take: 1 })).toEqual([
      { id: ids.fan, ...FAN, role: 'user', banned: false, createdAt: AT },
    ]);
  });

  it('answers the role and the ban flag as stored', async () => {
    const rows = await UserRepository.findPage({ search: prefix, skip: 1, take: 2 });

    expect(rows.map(({ id, role, banned }) => ({ id, role, banned }))).toEqual([
      { id: ids.banned, role: 'user', banned: true },
      { id: ids.admin, role: 'admin', banned: false },
    ]);
  });

  it('answers nobody for a search no user matches', async () => {
    expect(await UserRepository.findPage({ search: `${prefix}nobody`, skip: 0, take: 10 })).toEqual(
      []
    );
  });
});
