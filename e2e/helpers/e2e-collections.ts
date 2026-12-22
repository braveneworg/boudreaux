/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MODEL_DEFINITIONS } from '@fakefour/data-models';

import { database } from './e2e-database';

/** The collection of every model. */
export const modelCollectionNames = (): string[] =>
  Object.values(MODEL_DEFINITIONS).map(({ collection }) => collection);

/** The names of the collections the database holds. */
export const listCollectionNames = async (): Promise<string[]> => {
  const collections = await (await database.connection()).listCollections();
  return collections.map(({ name }) => name);
};

/**
 * Create every model's collection that the database lacks.
 *
 * The E2E database starts empty and nothing else creates its collections, so
 * one the seed never writes is created by its first insert, mid-suite.
 * Mongo aborts a transaction whose insert creates a collection while another
 * write creates it too ("Transaction with { txnNumber: N } has been
 * aborted"), failing whichever spec's transaction loses. Production never
 * meets this: its schema push creates every collection.
 */
export const ensureModelCollections = async (): Promise<void> => {
  const connection = await database.connection();
  const existing = new Set(await listCollectionNames());
  for (const name of modelCollectionNames()) {
    if (!existing.has(name)) await connection.createCollection(name);
  }
};
