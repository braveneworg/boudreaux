/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { modelNameOf } from '@fakefour/data-models';

import { dataConnection } from '@/lib/mongoose';

import { COLLECTION_NAMES } from './collection-names';
import { deleteRows, insertRow, readDocument } from './contract-database';
import { shapeOf, type SeedRow } from './documents';
import { sampleRow } from './sample-rows';

import type { ContractModel } from './stored-rows';
import type { Document } from 'mongodb';

// Contract: a row seeded through the driver is stored in the same document as
// one the application writes through its schemas: the same fields, the same BSON
// types, the same defaults, and nothing where nothing was given. Without it a
// spec could pass on documents production never holds. Runs only under
// `pnpm run test:db`.
//
// Each case stores and removes its own rows.

const prefix = `__contract:${randomUUID()}:`;

// Safe: `COLLECTION_NAMES` is typed to have exactly the models as its keys.
const MODELS = Object.keys(COLLECTION_NAMES) as ContractModel[];

/** A stored value's BSON type beside the value, so int32 5 and int64 5 differ. */
const describeValue = (value: unknown): string => {
  const type =
    typeof value === 'object' && value !== null && '_bsontype' in value
      ? String(value._bsontype)
      : typeof value;
  return `${type} ${JSON.stringify(value)}`;
};

/** What a document holds, field by field. Moments of the write itself differ, so only their type is kept. */
const describeDocument = (
  model: ContractModel,
  document: Document | null
): Record<string, string> => {
  const { timestamps } = shapeOf(model);
  return Object.fromEntries(
    Object.entries(document ?? {})
      .filter(([field]) => field !== '_id')
      .map(([field, value]) => [
        field,
        timestamps?.includes(field) && value instanceof Date
          ? 'the moment of the write'
          : describeValue(value),
      ])
  );
};

/** Store a row, read the document, and take it out again. */
const storedBy = async <M extends ContractModel>(
  model: M,
  row: SeedRow<M>,
  store: (model: M, row: SeedRow<M>) => Promise<string>
): Promise<Record<string, string>> => {
  const rowId = await store(model, row);
  try {
    return describeDocument(model, await readDocument(model, rowId));
  } finally {
    await deleteRows<ContractModel>(model, { id: rowId });
  }
};

/** Store a row the way the application does, and answer its id. */
const createThroughSchema = async <M extends ContractModel>(
  model: M,
  row: SeedRow<M>
): Promise<string> => {
  const { textId } = shapeOf(model);
  const document = Object.fromEntries(
    Object.entries(row).map(([field, value]) => [field === textId ? '_id' : field, value])
  );
  const [created] = await dataConnection().model(modelNameOf(model)).create([document]);
  return String(created?._id);
};

describe('a seeded row (Docker Mongo contract)', () => {
  it.each(MODELS)('is stored as the schema stores it: %s', async (model) => {
    const row = sampleRow(model, prefix);
    const bySchema = await storedBy(model, row, createThroughSchema);
    const byDriver = await storedBy(model, row, insertRow);

    expect(byDriver).toEqual(bySchema);
  });

  // The documents cannot show this one: a byte count and any other integer are
  // stored alike, and differ only in how they are read.
  it.each(MODELS)('is read with its byte counts as bigints: %s', (model) => {
    const given = Object.entries(sampleRow(model, prefix))
      .filter(([, value]) => typeof value === 'bigint')
      .map(([field]) => field);

    expect([...(shapeOf(model).bigints ?? [])].sort()).toEqual(given.sort());
  });
});
