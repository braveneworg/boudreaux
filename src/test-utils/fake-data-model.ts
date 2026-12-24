/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { modelNameOf, type ModelKey } from '@fakefour/data-models';

import { dataConnection, dataModel } from '@/lib/mongoose';

import type { Mock } from 'vitest';

/**
 * Stand-ins for Mongoose in repository unit specs (ADR-0036). A spec mocks
 * `@/lib/mongoose`, gives each model a {@link FakeModel}, and has each model
 * method answer a {@link FakeQuery}; the spec then asserts the filter, the
 * update and the chained calls the repository sent. What MongoDB does with
 * them is the contract specs' job.
 *
 *   vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));
 *   const images = fakeModel();
 *   beforeEach(() => useFakeModels({ image: images }));
 *   images.find.mockReturnValueOnce(fakeQuery([{ _id, src }]));
 */

/** A call chained onto a query: `['sort', { sortOrder: 1 }]`. */
export type ChainedCall = [method: string, ...args: unknown[]];

const CHAINED = ['sort', 'select', 'session', 'lean', 'orFail', 'limit', 'skip', 'collation'];

/** A query that answers one result, and records each call chained onto it. */
export interface FakeQuery extends PromiseLike<unknown> {
  readonly chain: ChainedCall[];
  exec: () => Promise<unknown>;
}

/** A query answering `result`, or rejecting with `failure` when one is given. */
export const fakeQuery = (result: unknown, failure?: Error): FakeQuery => {
  const chain: ChainedCall[] = [];
  const settle = (): Promise<unknown> =>
    failure ? Promise.reject(failure) : Promise.resolve(result);
  const query: FakeQuery = {
    chain,
    exec: settle,
    then: (onFulfilled, onRejected) => settle().then(onFulfilled, onRejected),
  };
  for (const method of CHAINED) {
    Reflect.set(query, method, (...args: unknown[]) => {
      chain.push([method, ...args]);
      return query;
    });
  }
  return query;
};

/** What a query with `orFail()` rejects with when it matches nothing: `fakeQuery(null, NO_DOCUMENT)`. */
export const NO_DOCUMENT = Object.assign(new Error('none'), { name: 'DocumentNotFoundError' });

/** What a query rejects with when no database server can be reached: `fakeQuery(null, NO_SERVER)`. */
export const NO_SERVER = Object.assign(new Error('down'), { name: 'MongoServerSelectionError' });

const MODEL_METHODS = [
  'aggregate',
  'bulkWrite',
  'countDocuments',
  'create',
  'deleteMany',
  'deleteOne',
  'distinct',
  'exists',
  'find',
  'findById',
  'findOne',
  'findOneAndDelete',
  'findOneAndUpdate',
  'insertMany',
  'updateMany',
  'updateOne',
] as const;

/** A model whose every method is a mock, to be given a {@link FakeQuery} or a value. */
export type FakeModel = Record<(typeof MODEL_METHODS)[number], Mock>;

export const fakeModel = (): FakeModel =>
  // Safe: built with one mock for each name of the type.
  Object.fromEntries(MODEL_METHODS.map((method) => [method, vi.fn()])) as FakeModel;

/** The session the fake connection's transactions hand their work. */
export const FAKE_SESSION = { id: 'fake-session' };

/**
 * Have `dataModel` answer these fakes, and `dataConnection` a connection
 * that runs a transaction's work at once, with {@link FAKE_SESSION}, and
 * looks models up by name as the delete function does. A model with no
 * fake fails the spec when it is asked for.
 */
export const useFakeModels = (models: Partial<Record<ModelKey, FakeModel>>): void => {
  // Safe: `Object.entries` widens the keys to text; `models` is keyed by ModelKey.
  const entries = Object.entries(models) as Array<[ModelKey, FakeModel]>;
  const byKey = new Map<string, FakeModel>(entries);
  const byName = new Map(entries.map(([key, model]) => [modelNameOf(key), model]));
  const lookUp = (found: FakeModel | undefined, name: string): FakeModel => {
    if (!found) throw new Error(`No fake for the ${name} model`);
    return found;
  };
  // Safe: the repositories call only the methods a FakeModel has.
  vi.mocked(dataModel).mockImplementation(
    (key) => lookUp(byKey.get(key), key) as unknown as ReturnType<typeof dataModel>
  );
  const connection = {
    transaction: (work: (session: unknown) => Promise<unknown>) => work(FAKE_SESSION),
    model: (name: string) => lookUp(byName.get(name), name),
  };
  // Safe: the repositories and their helpers ask the connection for nothing else.
  vi.mocked(dataConnection).mockReturnValue(
    connection as unknown as ReturnType<typeof dataConnection>
  );
};
