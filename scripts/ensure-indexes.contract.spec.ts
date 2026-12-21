/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { MODEL_DEFINITIONS } from '@fakefour/data-models';
import { MongoClient, type Db } from 'mongodb';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { ensureIndexes } from './ensure-indexes';

// Contract: the script that replaces `prisma db push` (ADR-0036) creates
// every index the schemas declare, under Prisma's names, and changes nothing
// when one would have to be dropped. Each case has a database of its own,
// dropped after it. Runs only under `pnpm run test:db`.

const DECLARED_COUNT = Object.values(MODEL_DEFINITIONS).reduce(
  (count, { indexes }) => count + indexes.length,
  0
);

let client: MongoClient;
let db: Db;

/** Every index in the database but the `_id` ones, as `collection.name`. */
const indexNames = async (): Promise<string[]> => {
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const names = await Promise.all(
    collections.map(async ({ name }) =>
      (await db.collection(name).indexes())
        .filter((index) => index.name !== '_id_')
        .map((index) => `${name}.${String(index.name)}`)
    )
  );
  return names.flat().sort();
};

beforeEach(async () => {
  client = new MongoClient(requireContractDatabaseUrl());
  db = client.db(`boudreaux-contract-indexes-${randomUUID()}`);
});

afterEach(async () => {
  // Only ever this case's own database.
  await db.dropDatabase();
  await client.close();
});

describe('ensureIndexes (Docker Mongo contract)', () => {
  it('creates every declared index in an empty database', async () => {
    const { created, conflicts } = await ensureIndexes(db);

    expect({ created: created.length, conflicts, stored: (await indexNames()).length }).toEqual({
      created: DECLARED_COUNT,
      conflicts: [],
      stored: DECLARED_COUNT,
    });
  });

  it('creates nothing the second time', async () => {
    await ensureIndexes(db);

    await expect(ensureIndexes(db)).resolves.toEqual({ created: [], conflicts: [] });
  });

  it('changes nothing, and says why, when an index would be dropped', async () => {
    await db.collection('tags').createIndex({ name: 1 }, { name: 'Tag_name_key' });

    const { created, conflicts } = await ensureIndexes(db);

    expect({ created, conflicts, stored: await indexNames() }).toEqual({
      created: [],
      conflicts: [
        'tags.Tag_name_key differs from the schema, so it would be dropped and made again',
      ],
      stored: ['tags.Tag_name_key'],
    });
  });
});
