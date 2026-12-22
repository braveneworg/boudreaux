/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { Long, MongoClient, ObjectId, type Db, type Document } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { applyRemovals, restoreRemoved } from './cleanup-apply';
import { planCleanup } from './cleanup-plan';

// Contract: `clean-up --apply` and `restore-removed` on a real database.
// Each case has a database of its own, dropped after it. Runs only under
// `pnpm run test:db`.

let client: MongoClient;
let db: Db;

beforeEach(async () => {
  const url = new URL(requireContractDatabaseUrl());
  url.pathname = `/boudreaux-cleanup-apply-${randomUUID()}`;
  client = new MongoClient(url.toString());
  db = client.db();
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

const userId = new ObjectId();
const goneId = new ObjectId();
const purchaseId = new ObjectId();

/** A database with one of everything the clean-up removes, and a purchase it keeps. */
const seedLeftovers = async (): Promise<void> => {
  await db.collection('users').insertOne({ _id: userId });
  await db.collection('sessions').insertMany([{ userId }, { userId: goneId, token: 't' }]);
  await db.collection('urls').insertOne({ releaseId: goneId });
  await db.collection('verifications').insertOne({ identifier: 'i', legacy: Long.fromNumber(5) });
  await db.collection('Genre').insertOne({ name: 'g' });
  await db.collection('Genre').createIndex({ name: 1 }, { name: 'Genre_name_key', unique: true });
  await db.collection('releasePurchases').insertOne({
    _id: purchaseId,
    userId: goneId,
    releaseId: goneId,
    amountPaid: Long.fromNumber(700),
  });
};

/** Every collection and its documents, numbers as stored. */
const snapshot = async (): Promise<Record<string, Document[]>> => {
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const read = await Promise.all(
    collections.map(async ({ name }) => [
      name,
      await db.collection(name).find({}, { promoteValues: false }).sort({ _id: 1 }).toArray(),
    ])
  );
  return Object.fromEntries(read.sort(([a], [b]) => String(a).localeCompare(String(b))));
};

describe('applyRemovals (Docker Mongo contract)', () => {
  it('removes and clears what the plan lists, and keeps the purchase', async () => {
    await seedLeftovers();

    await applyRemovals(db, (await planCleanup(db)).entries);

    const after = await snapshot();
    expect({
      sessions: after.sessions?.length,
      url: after.urls?.[0]?.releaseId,
      legacy: 'legacy' in (after.verifications?.[0] ?? {}),
      genre: 'Genre' in after,
      purchases: after.releasePurchases?.length,
    }).toEqual({ sessions: 1, url: null, legacy: false, genre: false, purchases: 1 });
  });

  it('counts what it changed, the rows of a dropped collection with the collection', async () => {
    await seedLeftovers();

    const counts = await applyRemovals(db, (await planCleanup(db)).entries);

    expect(counts).toEqual({ rows: 1, fields: 1, links: 1, collections: 1 });
  });

  it('changes nothing, and says so, when run a second time on the same entries', async () => {
    await seedLeftovers();
    const { entries } = await planCleanup(db);
    await applyRemovals(db, entries);

    const counts = await applyRemovals(db, entries);

    expect(counts).toEqual({ rows: 0, fields: 0, links: 0, collections: 0 });
  });

  it('finds nothing left to remove afterwards', async () => {
    await seedLeftovers();
    await applyRemovals(db, (await planCleanup(db)).entries);

    const { entries } = await planCleanup(db);

    expect(entries.filter(({ kind }) => kind !== 'kept')).toEqual([]);
  });
});

describe('restoreRemoved (Docker Mongo contract)', () => {
  it('puts back every document exactly as it was stored', async () => {
    await seedLeftovers();
    const before = await snapshot();
    const { entries } = await planCleanup(db);
    await applyRemovals(db, entries);

    await restoreRemoved(db, entries);

    expect(await snapshot()).toEqual(before);
  });

  it('builds a dropped collection’s indexes again', async () => {
    await seedLeftovers();
    const { entries } = await planCleanup(db);
    await applyRemovals(db, entries);

    await restoreRemoved(db, entries);

    const indexes = await db.collection('Genre').indexes();
    expect(indexes.map(({ name, unique }) => [name, unique])).toEqual([
      ['_id_', undefined],
      ['Genre_name_key', true],
    ]);
  });

  it('changes nothing when run a second time', async () => {
    await seedLeftovers();
    const { entries } = await planCleanup(db);
    await applyRemovals(db, entries);
    await restoreRemoved(db, entries);
    const once = await snapshot();

    const counts = await restoreRemoved(db, entries);

    expect([await snapshot(), counts]).toEqual([
      once,
      { rows: 0, fields: 0, links: 0, collections: 0 },
    ]);
  });
});
