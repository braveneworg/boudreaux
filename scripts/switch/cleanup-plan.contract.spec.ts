/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { Long, MongoClient, ObjectId, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { planCleanup } from './cleanup-plan';

import type { RemovedEntry } from './removed-file';

// Contract: what `clean-up` would remove, read from a real database. Each
// case has a database of its own, dropped after it. Runs only under
// `pnpm run test:db`.

let client: MongoClient;
let db: Db;

beforeEach(async () => {
  const url = new URL(requireContractDatabaseUrl());
  url.pathname = `/boudreaux-contract-cleanup-${randomUUID()}`;
  client = new MongoClient(url.toString());
  db = client.db();
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

const kinds = (entries: RemovedEntry[], kind: RemovedEntry['kind']): RemovedEntry[] =>
  entries.filter((entry) => entry.kind === kind);

const userId = new ObjectId();
const goneId = new ObjectId();

describe('planCleanup (Docker Mongo contract)', () => {
  it('removes a row whose parent is not stored, whole', async () => {
    await db.collection('users').insertOne({ _id: userId });
    const orphan = { _id: new ObjectId(), userId: goneId, token: 't' };
    await db.collection('sessions').insertMany([{ userId }, orphan]);

    const { entries } = await planCleanup(db);

    expect(kinds(entries, 'row')).toEqual([
      { kind: 'row', collection: 'sessions', document: orphan },
    ]);
  });

  it('removes the rows below a removed row too', async () => {
    const releaseId = new ObjectId();
    const formatId = new ObjectId();
    await db.collection('releases').insertOne({ _id: new ObjectId() });
    await db.collection('releaseDigitalFormats').insertOne({ _id: formatId, releaseId });
    await db.collection('releaseDigitalFormatFiles').insertOne({ _id: new ObjectId(), formatId });

    const { entries } = await planCleanup(db);

    expect(
      kinds(entries, 'row')
        .map(({ collection }) => collection)
        .sort()
    ).toEqual(['releaseDigitalFormatFiles', 'releaseDigitalFormats']);
  });

  // Removing it would lift the ban (owner's decision, 2026-12-21).
  it('keeps a ban whose admin is not stored, listing it', async () => {
    const banId = new ObjectId();
    await db
      .collection('bannedIdentities')
      .insertOne({ _id: banId, email: 'e', bannedByAdminId: goneId });

    const { entries } = await planCleanup(db);

    expect([kinds(entries, 'row'), kinds(entries, 'kept')]).toEqual([
      [],
      [{ kind: 'kept', collection: 'bannedIdentities', id: banId }],
    ]);
  });

  it('keeps an orphaned purchase, listing it', async () => {
    const purchaseId = new ObjectId();
    await db
      .collection('releasePurchases')
      .insertOne({ _id: purchaseId, userId: goneId, releaseId: goneId });

    const { entries } = await planCleanup(db);

    expect([kinds(entries, 'row'), kinds(entries, 'kept')]).toEqual([
      [],
      [{ kind: 'kept', collection: 'releasePurchases', id: purchaseId }],
    ]);
  });

  it('clears a link to a parent that is not stored, as its delete rule says', async () => {
    const urlId = new ObjectId();
    await db.collection('urls').insertOne({ _id: urlId, releaseId: goneId });

    const { entries } = await planCleanup(db);

    expect(kinds(entries, 'link')).toEqual([
      { kind: 'link', collection: 'urls', id: urlId, field: 'releaseId', value: goneId },
    ]);
  });

  it('unsets the fields no schema names, keeping each value', async () => {
    const id = new ObjectId();
    await db
      .collection('verifications')
      .insertOne({ _id: id, identifier: 'i', legacy: Long.fromNumber(5) });

    const { entries } = await planCleanup(db);

    expect(kinds(entries, 'field')).toEqual([
      {
        kind: 'field',
        collection: 'verifications',
        id,
        field: 'legacy',
        value: Long.fromNumber(5),
      },
    ]);
  });

  it('drops a retired collection nothing links to, keeping its documents in the file', async () => {
    const genre = { _id: new ObjectId(), name: 'g' };
    await db.collection('Genre').insertOne(genre);
    await db.collection('Genre').createIndex({ name: 1 }, { name: 'Genre_name_key', unique: true });
    await db.createCollection('instruments');

    const { entries } = await planCleanup(db);

    expect([kinds(entries, 'dropped'), kinds(entries, 'row')]).toEqual([
      [
        {
          kind: 'dropped',
          collection: 'Genre',
          indexes: [{ v: 2, key: { name: 1 }, name: 'Genre_name_key', unique: true }],
        },
        { kind: 'dropped', collection: 'instruments', indexes: [] },
      ],
      [{ kind: 'row', collection: 'Genre', document: genre }],
    ]);
  });

  // Nothing reads them (owner's decision, 2026-12-21); the file keeps them.
  it('drops a retired collection rows still link to, clearing the links its rule cleared', async () => {
    const tagId = new ObjectId();
    const releaseId = new ObjectId();
    await db.collection('Tag').insertOne({ _id: tagId, name: 't' });
    await db.collection('releases').insertOne({ _id: releaseId, tagId });
    await db.collection('Label').insertOne({ name: 'l' });
    await db.collection('artistLabels').insertOne({ artistId: goneId, labelId: new ObjectId() });

    const { entries } = await planCleanup(db);

    expect([
      kinds(entries, 'dropped').map(({ collection }) => collection),
      kinds(entries, 'link').filter((entry) => entry.collection === 'releases'),
    ]).toEqual([
      ['Label', 'Tag'],
      [{ kind: 'link', collection: 'releases', id: releaseId, field: 'tagId', value: tagId }],
    ]);
  });

  // The owner's decision, 2026-12-22: nothing reads them; the file keeps them.
  it('drops a collection Prisma left behind, keeping its documents and indexes in the file', async () => {
    const token = { _id: new ObjectId(), identifier: 'i', token: 't' };
    await db.collection('VerificationToken').insertOne(token);
    await db
      .collection('VerificationToken')
      .createIndex({ token: 1 }, { name: 'VerificationToken_token_key', unique: true });
    await db.createCollection('ReleaseTrack');

    const { entries } = await planCleanup(db);

    expect([kinds(entries, 'dropped'), kinds(entries, 'row')]).toEqual([
      [
        { kind: 'dropped', collection: 'ReleaseTrack', indexes: [] },
        {
          kind: 'dropped',
          collection: 'VerificationToken',
          indexes: [{ v: 2, key: { token: 1 }, name: 'VerificationToken_token_key', unique: true }],
        },
      ],
      [{ kind: 'row', collection: 'VerificationToken', document: token }],
    ]);
  });

  it('plans nothing on a clean database', async () => {
    await db.collection('users').insertOne({ _id: userId, email: 'e' });
    await db.collection('sessions').insertOne({ userId });

    await expect(planCleanup(db)).resolves.toEqual({ entries: [] });
  });

  it('leaves the chat’s and submissions’ collections alone', async () => {
    await db.collection('ChatMessage').insertOne({ userId: goneId, anything: 1 });

    await expect(planCleanup(db)).resolves.toEqual({ entries: [] });
  });
});
