/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { MongoClient, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { findOldCollections } from './check-collection-names';

// Contract: a deploy is refused while a collection still has the name Prisma
// stored it under (ADR-0036). Each case has a database of its own, dropped
// after it. Runs only under `pnpm run test:db`.

const SCRIPT_MS = 20_000;

let client: MongoClient;
let db: Db;
let url: string;

/** Run the script as a deploy does, against this case's own database. */
const runScript = (databaseUrl: string): { status: number | null; stderr: string } => {
  const { status, stderr } = spawnSync(
    'node_modules/.bin/tsx',
    ['scripts/check-collection-names.ts'],
    {
      env: { NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: databaseUrl },
      encoding: 'utf8',
    }
  );
  return { status, stderr };
};

beforeEach(async () => {
  const name = `boudreaux-contract-names-${randomUUID()}`;
  const ownUrl = new URL(requireContractDatabaseUrl());
  ownUrl.pathname = `/${name}`;
  url = ownUrl.toString();
  client = new MongoClient(url);
  db = client.db();
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

describe('findOldCollections (Docker Mongo contract)', () => {
  it('finds every collection that still has its old name', async () => {
    await db.createCollection('User');
    await db.createCollection('ArtistBioImage');
    await db.createCollection('releases');

    await expect(findOldCollections(db)).resolves.toEqual(['ArtistBioImage', 'User']);
  });

  it('finds none once every collection has its new name', async () => {
    await Promise.all(
      Object.values(MODEL_DEFINITIONS).map(({ collection }) => db.createCollection(collection))
    );

    await expect(findOldCollections(db)).resolves.toEqual([]);
  });

  it('passes over a collection no model was ever stored in', async () => {
    await db.createCollection('ChatMessage');

    await expect(findOldCollections(db)).resolves.toEqual([]);
  });
});

describe('the script a deploy runs (Docker Mongo contract)', () => {
  it(
    'fails, naming the collections, while an old name is there',
    async () => {
      await db.createCollection('User');

      const { status, stderr } = runScript(url);

      expect({ status, named: stderr.includes('User') }).toEqual({ status: 1, named: true });
    },
    SCRIPT_MS
  );

  it(
    'passes once the collections are renamed',
    async () => {
      await db.createCollection('users');

      expect(runScript(url)).toEqual({ status: 0, stderr: '' });
    },
    SCRIPT_MS
  );

  it(
    'fails when the database cannot be asked',
    () => {
      const unreachable = 'mongodb://localhost:1/none?serverSelectionTimeoutMS=200';

      expect(runScript(unreachable).status).toBe(1);
    },
    SCRIPT_MS
  );
});
