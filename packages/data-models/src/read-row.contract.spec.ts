/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { shapeOf } from '@/test-utils/contract-db/documents';
import { sampleRow, sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import { STORED_SHAPES } from '@/test-utils/contract-db/stored-shapes';

import { boundModel } from './bind';
import { toRow } from './read-row';
import { MODEL_DEFINITIONS, type ModelKey } from './registry';
import { openContractConnection } from '../test-utils/contract-support';

import type { Connection, Schema } from 'mongoose';

// Contract: a document read with `lean()` and `toRow` is the row the domain
// types promise, for every model: each field that was given as it was given
// (an id as text, a byte count as a `bigint`), a field that has a default
// with that default, an absent list as `[]` and any other absent field as
// `null`. It reads on a connection of its own, as each of the package's
// callers does. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

/** Every model with a sample. */
const MODELS = Object.keys(STORED_SHAPES).filter(
  (key): key is ModelKey & keyof typeof STORED_SHAPES => key in MODEL_DEFINITIONS
);

let connection: Connection;

beforeAll(async () => {
  connection = await openContractConnection();
});

afterAll(async () => {
  await removeSeeded();
  await connection.close();
});

const ARTIST_LINKS = { websites: [{ url: 'https://example.com' }], social: [], contact: [] };
const WEBSITE_AS_READ = { url: 'https://example.com', label: null };

const schemaOf = (model: ModelKey): Schema => Reflect.get(MODEL_DEFINITIONS, model).schema;

/** What a document that holds none of its model's fields reads as, its id aside. */
const absentRow = (model: ModelKey): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(schemaOf(model).paths)
      .filter(([path]) => path !== '_id')
      .map(([path, { instance }]) => [path, instance === 'Array' ? [] : null])
  );

/** Read a stored document as the package's callers do. */
const readThroughSchema = async (model: ModelKey, id: string): Promise<unknown> =>
  toRow(model, await boundModel(connection, model).findById(id).lean());

describe('a stored row (Docker Mongo contract)', () => {
  it.each(MODELS)('reads as it was given, and the rest filled in: %s', async (model) => {
    const { timestamps = [], defaults } = shapeOf(model);
    const given = {
      ...sampleRow(model, `${prefix}${randomUUID()}`),
      ...(model === 'artist' && { links: ARTIST_LINKS }),
    };
    const id = await seed(model, given);

    expect(await readThroughSchema(model, id)).toEqual({
      ...absentRow(model),
      ...defaults,
      ...Object.fromEntries(timestamps.map((field) => [field, expect.any(Date)])),
      ...given,
      // An embedded document reads its own absent fields the same way.
      ...(model === 'artist' && { links: { ...ARTIST_LINKS, websites: [WEBSITE_AS_READ] } }),
      id,
    });
  });

  // A document written before the schema gave a field its default has none.
  it.each(MODELS)('reads its defaults where none is stored, unless optional: %s', async (model) => {
    const { defaults = {} } = shapeOf(model);
    const unstored = Object.fromEntries(Object.keys(defaults).map((field) => [field, undefined]));
    const id = await seed(model, unstored);

    expect(await readThroughSchema(model, id)).toMatchObject(
      Object.fromEntries(
        Object.entries(defaults).map(([field, value]) => [
          field,
          schemaOf(model).path(field).isRequired ? value : Reflect.get(absentRow(model), field),
        ])
      )
    );
  });
});
