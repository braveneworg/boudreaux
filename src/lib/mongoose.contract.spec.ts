/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { MODEL_DEFINITIONS, modelNameOf, type ModelKey } from '@fakefour/data-models';

import { closeDataConnection, createDataConnection, dataModel } from '@/lib/mongoose';
import {
  countRows,
  deleteRows,
  readDocument,
  requireContractDatabaseUrl,
} from '@/test-utils/contract-db/contract-database';

// Contract: the connection the repositories use (ADR-0036). Every model
// is stored in its own collection, a write or filter naming an unknown field
// is refused, no `__v` is written, and connecting creates no collection or
// index: the index script does that. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

const MODEL_KEYS = Object.keys(MODEL_DEFINITIONS).filter(
  (key): key is ModelKey => key in MODEL_DEFINITIONS
);

/** The contract database's URL with its database name swapped for `name`. */
const urlOfDatabase = (name: string): string => {
  const url = new URL(requireContractDatabaseUrl());
  url.pathname = `/${name}`;
  return url.toString();
};

afterAll(async () => {
  await deleteRows('producer', { name: { startsWith: prefix } });
  await closeDataConnection();
});

describe('the Mongoose connection (Docker Mongo contract)', () => {
  it.each(MODEL_KEYS)('stores %s in the collection its schema names', (key) => {
    const { modelName, collection } = dataModel(key);

    expect({ modelName, collection: collection.collectionName }).toEqual({
      modelName: modelNameOf(key),
      collection: Reflect.get(MODEL_DEFINITIONS, key).collection,
    });
  });

  it('writes no __v', async () => {
    const { _id } = await dataModel('producer').create({ name: `${prefix}plain` });

    const stored = await readDocument('producer', String(_id));

    expect(Object.keys(stored ?? {}).sort()).toEqual(['_id', 'createdAt', 'name', 'updatedAt']);
  });

  it('refuses a write naming an unknown field, and stores nothing', async () => {
    const name = `${prefix}unknown-write`;

    // Through a variable, as input the compiler cannot see arrives.
    const document = { name, nickname: 'x' };

    await expect(dataModel('producer').create(document)).rejects.toThrow(/nickname/);
    await expect(countRows('producer', { name })).resolves.toBe(0);
  });

  it('refuses a filter naming an unknown field', async () => {
    const filter: Record<string, unknown> = { nickname: 'x' };

    await expect(dataModel('producer').find(filter).lean()).rejects.toThrow(/nickname/);
  });

  it('creates no collection or index when its models start', async () => {
    const name = `boudreaux-contract-empty-${randomUUID()}`;
    const connection = createDataConnection(urlOfDatabase(name));
    try {
      await Promise.all(MODEL_KEYS.map((key) => connection.model(modelNameOf(key)).init()));
      await connection.asPromise();

      const collections = await connection.listCollections();

      expect(collections.map(({ name: collection }) => collection)).toEqual([]);
    } finally {
      // Only ever this spec's own database, empty unless the case failed.
      await connection.dropDatabase();
      await connection.close();
    }
  });
});
