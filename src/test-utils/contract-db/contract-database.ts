/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MongoClient, type Collection, type Document } from 'mongodb';

import { COLLECTION_NAMES } from './collection-names';
import {
  toDocument,
  toFilter,
  toRow,
  type ReadableField,
  type RowMatch,
  type SeedRow,
} from './documents';
import { UNIQUE_INDEXES } from './unique-indexes';

import type { ContractModel, StoredRows } from './stored-rows';

/**
 * What the contract specs seed with and check through: the MongoDB driver,
 * not the library the repositories use, so a spec can judge that library and
 * the one that replaces it (ADR-0036).
 */

const DOCKER_MONGO = 'mongodb://localhost:27018/';

/**
 * The URL of the contract database, once it is known to be the Docker one.
 *
 * @throws When `DATABASE_URL` names anything but the Docker Mongo. Worktrees
 * carry copies of the real `.env*` files, so a missing or foreign URL means
 * the run would reach live data.
 */
export const requireContractDatabaseUrl = (): string => {
  const url = process.env.DATABASE_URL ?? '';
  if (!url.startsWith(DOCKER_MONGO)) {
    throw new Error(
      `db-contract specs refuse to run: DATABASE_URL must start with ${DOCKER_MONGO} ` +
        '(the Docker Mongo from `pnpm run e2e:docker:up`). Run them with `pnpm run test:db`, ' +
        'which scopes the URL to the command.'
    );
  }
  return url;
};

let client: MongoClient | null = null;

const collectionOf = (model: ContractModel): Collection<Document> => {
  // Integers stay `Long` on the way in: which become a `bigint` is the model's to say.
  client ??= new MongoClient(requireContractDatabaseUrl(), { promoteLongs: false });
  return client.db().collection(Reflect.get(COLLECTION_NAMES, model));
};

/** Close the connection, if a spec opened one. `setupTests.db.ts` calls it after each spec file. */
export const closeContractDatabase = async (): Promise<void> => {
  await client?.close();
  client = null;
};

/** Store one row, and answer its id. */
export const insertRow = async <M extends ContractModel>(
  model: M,
  row: SeedRow<M>
): Promise<string> => {
  const { insertedId } = await collectionOf(model).insertOne(toDocument(model, row, new Date()));
  return String(insertedId);
};

/** Store several rows, in the order given. */
export const insertRows = async <M extends ContractModel>(
  model: M,
  rows: Array<SeedRow<M>>
): Promise<void> => {
  const now = new Date();
  await collectionOf(model).insertMany(rows.map((row) => toDocument(model, row, now)));
};

/** The named fields of every row matched, ordered by one field and then by id, or by id alone. */
export const findRows = async <M extends ContractModel, F extends ReadableField<M>>(
  model: M,
  match: RowMatch<M>,
  fields: readonly F[],
  orderBy?: ReadableField<M>
): Promise<Array<Pick<StoredRows[M], F>>> => {
  const documents = await collectionOf(model)
    .find(toFilter(model, match))
    // Safe: `1` widens to `number` inside the spread, and the driver wants a pair.
    .sort([...(orderBy ? [[String(orderBy), 1] as [string, 1]] : []), ['_id', 1]])
    .toArray();
  return documents.map((document) => toRow(model, document, fields));
};

/**
 * The named fields of one row by its id.
 *
 * @throws When no row has the id.
 */
export const readRow = async <M extends ContractModel, F extends ReadableField<M>>(
  model: M,
  id: string,
  fields: readonly F[]
): Promise<Pick<StoredRows[M], F>> => {
  const document = await collectionOf(model).findOne(toFilter<ContractModel>(model, { id }));
  if (!document) {
    throw new Error(`No ${model} has the id ${id}`);
  }
  return toRow(model, document, fields);
};

/** The ids of every row matched, in id order. */
export const findRowIds = async <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Promise<string[]> => {
  const documents = await collectionOf(model)
    .find(toFilter(model, match), { projection: { _id: 1 }, sort: { _id: 1 } })
    .toArray();
  return documents.map(({ _id }) => String(_id));
};

/** Every row matched as a whole document, no value converted, in id order. */
export const readDocuments = async <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Promise<Document[]> =>
  collectionOf(model)
    .find(toFilter(model, match), { promoteValues: false, sort: { _id: 1 } })
    .toArray();

/** How many rows are matched. */
export const countRows = async <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Promise<number> => collectionOf(model).countDocuments(toFilter(model, match));

/** Delete every row matched, and nothing that points at them: no delete rule runs here. */
export const deleteRows = async <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
): Promise<void> => {
  await collectionOf(model).deleteMany(toFilter(model, match));
};

/**
 * Create the unique indexes the specs rely on. A scratch database has none
 * until something creates them; creating one again changes nothing.
 *
 * `setupIndexes.db.ts` calls it once, before any spec runs. Building an index
 * locks its collection, and a transaction that writes there meanwhile fails
 * with a LockTimeout, so no spec may build one while others run.
 */
export const createUniqueIndexes = async (): Promise<void> => {
  for (const { model, fields, name } of UNIQUE_INDEXES) {
    const keys = Object.fromEntries(fields.map((field) => [field, 1]));
    await collectionOf(model).createIndex(keys, { name, unique: true });
  }
};

/** A stored document as the driver reads it, no value converted: what the shape spec compares. */
export const readDocument = async (model: ContractModel, id: string): Promise<Document | null> =>
  collectionOf(model).findOne(toFilter<ContractModel>(model, { id }), { promoteValues: false });
