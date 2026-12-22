/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { MongoClient, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { runRenames } from './renames';

// Contract: `rename` and `reverse` on a real database. Each case has a
// database of its own, dropped after it. Runs only under `pnpm run test:db`.

let client: MongoClient;
let db: Db;
let url: string;

beforeEach(async () => {
  const ownUrl = new URL(requireContractDatabaseUrl());
  ownUrl.pathname = `/boudreaux-contract-rename-${randomUUID()}`;
  url = ownUrl.toString();
  client = new MongoClient(url);
  db = client.db();
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

const names = async (): Promise<string[]> =>
  (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name).sort();

const seedOldNames = async (): Promise<void> => {
  await db.collection('User').insertMany([{ email: 'a' }, { email: 'b' }]);
  await db.collection('User').createIndex({ email: 1 }, { name: 'User_email_key', unique: true });
  await db.collection('Session').insertOne({ token: 't' });
};

describe('runRenames (Docker Mongo contract)', () => {
  it('renames each collection, keeping its documents and its indexes', async () => {
    await seedOldNames();

    await runRenames(db, 'forward', true);

    const indexes = await db.collection('users').indexes();
    expect([
      await names(),
      await db.collection('users').countDocuments(),
      indexes.map(({ name }) => name),
    ]).toEqual([['sessions', 'users'], 2, ['_id_', 'User_email_key']]);
  });

  it('changes nothing on a dry run', async () => {
    await seedOldNames();

    const { lines } = await runRenames(db, 'forward', false);

    expect([await names(), lines.at(-1)]).toEqual([
      ['Session', 'User'],
      'Dry run: nothing changed. Run again with --apply to rename 2 collections.',
    ]);
  });

  it('finds nothing to do on a second run', async () => {
    await seedOldNames();
    await runRenames(db, 'forward', true);

    const { lines, failed } = await runRenames(db, 'forward', true);

    expect([failed, lines.at(-1)]).toEqual([false, 'Nothing left to rename: 2 already done.']);
  });

  it('drops an empty collection under the new name first', async () => {
    await seedOldNames();
    await db.createCollection('users');

    await runRenames(db, 'forward', true);

    expect(await db.collection('users').countDocuments()).toBe(2);
  });

  it('renames nothing at all while one collection is refused', async () => {
    await seedOldNames();
    await db.collection('sessions').insertOne({ token: 'early' });

    const { failed } = await runRenames(db, 'forward', true);

    expect([failed, await names()]).toEqual([true, ['Session', 'User', 'sessions']]);
  });

  it('puts every name back on reverse', async () => {
    await seedOldNames();
    await runRenames(db, 'forward', true);

    await runRenames(db, 'back', true);

    expect([await names(), await db.collection('User').countDocuments()]).toEqual([
      ['Session', 'User'],
      2,
    ]);
  });
});

describe('switch:rename and switch:reverse, run as the owner runs them (Docker Mongo contract)', () => {
  const run = (...args: string[]): { status: number | null; stdout: string; stderr: string } => {
    const { status, stdout, stderr } = spawnSync(
      'node_modules/.bin/tsx',
      ['scripts/switch/rename.ts', ...args],
      { env: { NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: url }, encoding: 'utf8' }
    );
    return { status, stdout, stderr };
  };

  it('renames only with --apply', async () => {
    await seedOldNames();

    const dry = run();
    const applied = run('--apply');

    expect([dry.status, applied.status, await names()]).toEqual([0, 0, ['sessions', 'users']]);
  }, 30_000);

  it('reverses with --back', async () => {
    await db.collection('users').insertOne({});

    const { status, stdout } = run('--back', '--apply');

    expect([status, stdout.trim().split('\n').at(-1), await names()]).toEqual([
      0,
      'Renamed back 1 collections.',
      ['User'],
    ]);
  }, 30_000);

  it('refuses an argument it does not know, before it connects', () => {
    const { status, stderr } = run('--aply');

    expect([status, stderr]).toEqual([1, expect.stringContaining('Unknown argument: --aply')]);
  }, 30_000);

  it('exits 1 when a collection is refused', async () => {
    await db.collection('User').insertOne({});
    await db.collection('users').insertOne({});

    expect(run('--apply').status).toBe(1);
  }, 30_000);
});
