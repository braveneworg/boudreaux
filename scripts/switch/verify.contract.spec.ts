/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MongoClient, ObjectId, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

// Contract: the switch run in order on a real database, as the owner runs
// it — count, rename, clean-up, verify — and what verify refuses. Each case
// has a database and a folder of its own, removed after it. Runs only under
// `pnpm run test:db`.

const SWITCH_MS = 60_000;

let client: MongoClient;
let db: Db;
let url: string;
let folder: string;

beforeEach(async () => {
  const ownUrl = new URL(requireContractDatabaseUrl());
  ownUrl.pathname = `/boudreaux-verify-${randomUUID()}`;
  url = ownUrl.toString();
  client = new MongoClient(url);
  db = client.db();
  folder = mkdtempSync(join(tmpdir(), 'switch-verify-'));
  const userId = new ObjectId();
  await db.collection('User').insertOne({ _id: userId, email: 'e' });
  await db.collection('Session').insertMany([{ userId }, { userId: new ObjectId() }]);
  await db.collection('Genre').insertOne({ name: 'g' });
  await db.collection('ChatMessage').insertOne({});
});

afterEach(async () => {
  // Only ever this case's own database and folder.
  await db.dropDatabase();
  await client.close();
  rmSync(folder, { recursive: true, force: true });
});

const run = (script: string, ...args: string[]): { status: number | null; stdout: string } => {
  const { status, stdout } = spawnSync(
    'node_modules/.bin/tsx',
    [`scripts/switch/${script}.ts`, ...args],
    {
      env: { NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: url },
      encoding: 'utf8',
    }
  );
  return { status, stdout };
};

const before = (): string => join(folder, 'before.json');
const removed = (): string => join(folder, 'removed.jsonl.gz');

/** The switch's data steps, as section 4.3 of the plan runs them. */
const switchData = (): void => {
  run('count', '--save', before());
  run('rename', '--apply');
  run('clean-up', '--apply', '--file', removed());
};

const verify = (): { status: number | null; stdout: string } =>
  run('verify', '--before', before(), '--removed', removed());

describe('switch:verify (Docker Mongo contract)', () => {
  it(
    'passes after count, rename and clean-up',
    async () => {
      switchData();

      const { status, stdout } = verify();

      expect([status, stdout]).toEqual([0, expect.stringContaining('Counts: as expected')]);
    },
    SWITCH_MS
  );

  it(
    'fails, naming the collection, when a count differs',
    async () => {
      switchData();
      await db.collection('users').insertOne({});

      const { status, stdout } = verify();

      expect([status, stdout]).toEqual([
        1,
        expect.stringContaining('users holds 2 documents; expected 1'),
      ]);
    },
    SWITCH_MS
  );

  it(
    'fails when an index would have to be dropped',
    async () => {
      switchData();
      await db.collection('users').createIndex({ legacy: 1 }, { name: 'User_legacy_idx' });

      const { status, stdout } = verify();

      expect([status, stdout]).toEqual([
        1,
        expect.stringContaining('users.User_legacy_idx is not in the schema'),
      ]);
    },
    SWITCH_MS
  );

  it(
    'fails while an old name is left',
    async () => {
      run('count', '--save', before());

      const { status, stdout } = run('verify', '--before', before());

      expect(status).toBe(1);
      expect(stdout).toContain('Old names left:\n');
      expect(stdout).toContain('\n  User\n');
    },
    SWITCH_MS
  );

  it(
    'fails, naming it, while a retired collection is left',
    async () => {
      const labelId = new ObjectId();
      await db.collection('Label').insertOne({ _id: labelId, name: 'l' });
      await db.collection('ArtistLabel').insertOne({ artistId: new ObjectId(), labelId });
      switchData();

      const { status, stdout } = verify();

      expect([status, stdout]).toEqual([
        1,
        expect.stringContaining('Retired collections left:\n  Label (1 documents)'),
      ]);
    },
    SWITCH_MS
  );
});
