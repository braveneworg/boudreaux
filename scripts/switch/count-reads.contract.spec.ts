/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { MongoClient, ObjectId, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { readCountReport } from './count-reads';

// Contract: what `count` reads from a database before and after the rename.
// Each case has a database of its own, dropped after it. Runs only under
// `pnpm run test:db`.

let client: MongoClient;
let db: Db;
let url: string;

beforeEach(async () => {
  const ownUrl = new URL(requireContractDatabaseUrl());
  ownUrl.pathname = `/boudreaux-contract-count-${randomUUID()}`;
  url = ownUrl.toString();
  client = new MongoClient(url);
  db = client.db();
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

const userId = new ObjectId();
const releaseId = new ObjectId();

describe('readCountReport (Docker Mongo contract)', () => {
  it('counts each model under its old and its new name', async () => {
    await db.collection('User').insertMany([{ _id: userId }, { _id: new ObjectId() }]);
    await db.createCollection('releases');

    const { collections } = await readCountReport(db);

    expect(collections.filter(({ model }) => ['user', 'release'].includes(model))).toEqual([
      { model: 'user', oldName: 'User', newName: 'users', old: 2, new: null },
      { model: 'release', oldName: 'Release', newName: 'releases', old: null, new: 0 },
    ]);
  });

  it('counts the rows whose parent is not stored, per relation', async () => {
    await db.collection('User').insertOne({ _id: userId });
    await db.collection('Release').insertOne({ _id: releaseId });
    await db.collection('ReleasePurchase').insertMany([
      { userId, releaseId },
      { userId: new ObjectId(), releaseId },
      { userId: new ObjectId(), releaseId: new ObjectId() },
    ]);

    const { orphans } = await readCountReport(db);

    expect(orphans.filter(({ child }) => child === 'releasePurchase')).toEqual([
      { parent: 'release', child: 'releasePurchase', field: 'releaseId', rule: 'cascade', rows: 1 },
      { parent: 'user', child: 'releasePurchase', field: 'userId', rule: 'cascade', rows: 2 },
    ]);
  });

  it('reads the renamed collections once they hold the rows', async () => {
    await db.collection('users').insertOne({ _id: userId });
    await db.collection('sessions').insertMany([{ userId }, { userId: new ObjectId() }]);

    const { orphans } = await readCountReport(db);

    expect(orphans).toEqual([
      { parent: 'user', child: 'session', field: 'userId', rule: 'cascade', rows: 1 },
    ]);
  });

  it('passes over a link that is not set', async () => {
    await db.collection('Url').insertMany([{ releaseId: null }, {}]);

    await expect(readCountReport(db)).resolves.toMatchObject({ orphans: [] });
  });

  it('counts the documents holding a field no schema names', async () => {
    await db
      .collection('Verification')
      .insertMany([{ identifier: 'a', legacy: 1 }, { identifier: 'b', legacy: 2, other: 3 }, {}]);

    const { unknownFields } = await readCountReport(db);

    expect(unknownFields).toEqual([
      { collection: 'Verification', field: 'legacy', documents: 2 },
      { collection: 'Verification', field: 'other', documents: 1 },
    ]);
  });

  it('counts a retired collection and the rows still linking to it', async () => {
    await db.collection('Tag').insertOne({ name: 'x' });
    await db.collection('Release').insertMany([{ tagId: new ObjectId() }, { tagId: null }]);

    const { retired } = await readCountReport(db);

    expect(retired.find(({ oldName }) => oldName === 'Tag')).toEqual({
      oldName: 'Tag',
      newName: 'tags',
      old: 1,
      new: null,
      links: [{ model: 'release', field: 'tagId', rows: 1 }],
    });
  });

  it('counts the chat’s and submissions’ collections and any collection no list names', async () => {
    await db.collection('ChatMessage').insertMany([{}, {}]);
    await db.collection('Leftover').insertOne({});

    const { countedOnly, unlisted } = await readCountReport(db);

    expect([countedOnly.slice(0, 2), unlisted]).toEqual([
      [
        { name: 'ChatMessage', documents: 2 },
        { name: 'ChatUser', documents: null },
      ],
      [{ name: 'Leftover', documents: 1 }],
    ]);
  });
});

describe('switch:count, run as the owner runs it (Docker Mongo contract)', () => {
  const runCount = (databaseUrl: string): { status: number | null; stdout: string } => {
    const { status, stdout } = spawnSync('node_modules/.bin/tsx', ['scripts/switch/count.ts'], {
      env: { NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: databaseUrl },
      encoding: 'utf8',
    });
    return { status, stdout };
  };

  it('prints the counts and no stored value', async () => {
    await db.collection('User').insertOne({ email: 'member@example.com', legacy: 'kept-secret' });

    const { status, stdout } = runCount(url);

    expect(status).toBe(0);
    expect(stdout).toContain('User → users: 1 → none');
    expect(stdout).toContain('User.legacy: 1 documents');
    expect(stdout).not.toMatch(/member@example\.com|kept-secret/);
  }, 20_000);
});
