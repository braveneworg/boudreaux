/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { PRISMA_INDEXES } from './prisma-indexes';
import { MODEL_DEFINITIONS } from './registry';

/** The collection, name, keys and uniqueness an entry of the list stands for. */
const fromPrisma = PRISMA_INDEXES.map(([name, key]) => ({
  collection: name.slice(0, name.indexOf('_')),
  name,
  key,
  unique: name.endsWith('_key'),
}));

/** Orders indexes by name; Mongoose types a schema's index name as possibly absent. */
const byName = (left: { name?: string }, right: { name?: string }): number =>
  (left.name ?? '').localeCompare(right.name ?? '');

describe('the indexes the schemas declare', () => {
  it('are the ones Prisma made, under the same names, keys and uniqueness', () => {
    const declared = Object.values(MODEL_DEFINITIONS).flatMap(({ collection, indexes }) =>
      indexes.map(({ name, key, unique }) => ({ collection, name, key, unique }))
    );

    expect(declared.sort(byName)).toEqual(fromPrisma.sort(byName));
  });

  it('are declared on each schema itself, for Mongoose to create', () => {
    const onSchemas = Object.values(MODEL_DEFINITIONS).flatMap(({ schema }) =>
      schema.indexes().map(([key, { name, unique }]) => ({ name, key, unique: unique === true }))
    );

    expect(onSchemas.sort(byName)).toEqual(
      fromPrisma.map(({ name, key, unique }) => ({ name, key, unique })).sort(byName)
    );
  });
});
