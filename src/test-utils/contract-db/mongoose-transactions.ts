/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A failing step for a write through Mongoose: the step's words, which are
 * Prisma's, map to the model calls that do them, and the first such call on
 * the step's model fails inside the write's transaction. Its readers read
 * through that transaction's session, so they see what it has written and
 * not committed.
 */

import { dataModel } from '@/lib/mongoose';

import { toFilter } from './documents';

import type {
  FailingStep,
  ReadRows,
  StepOperation,
  TransactionReaders,
} from './library-transactions';
import type { ClientSession } from 'mongodb';

/** The model calls that do what each step word says. */
const CALLS_FOR = new Map<StepOperation, readonly string[]>([
  ['count', ['countDocuments']],
  ['create', ['create']],
  ['createMany', ['insertMany']],
  ['delete', ['deleteOne', 'deleteMany', 'findOneAndDelete']],
  ['update', ['updateOne', 'findOneAndUpdate']],
  ['updateMany', ['updateMany']],
]);

/** Every document matched, in key order, read through `session` or, without one, committed. */
const readRowsThrough =
  (session?: ClientSession): ReadRows =>
  async (model, match) => {
    const documents = await dataModel(model)
      .collection.find(toFilter(model, match), { session, sort: { _id: 1 } })
      .toArray();
    return documents.map((document) => ({ ...document, id: String(document._id) }));
  };

/** Every committed document matched, to compare with what an open transaction sees. */
export const readCommittedDocuments: ReadRows = readRowsThrough();

const readersThrough = (session?: ClientSession): TransactionReaders => {
  const readRows = readRowsThrough(session);
  return {
    readRows,
    readRowIds: async (model, match) => (await readRows(model, match)).map(({ id }) => id),
    readCommittedRows: readCommittedDocuments,
  };
};

const isSession = (value: unknown): value is ClientSession =>
  typeof value === 'object' && value !== null && 'inTransaction' in value;

/** The session a call was handed in its options, as `create` and `insertMany` take it. */
const sessionAmong = (args: unknown[]): ClientSession | undefined =>
  args
    .map((arg) =>
      typeof arg === 'object' && arg !== null ? Reflect.get(arg, 'session') : undefined
    )
    .find(isSession);

/**
 * A query that fails when it runs. It takes every chained call, keeps the
 * session one of them hands it, and rejects through `fail` when awaited.
 */
const failingQuery = (
  args: unknown[],
  fail: (session?: ClientSession) => Promise<never>
): object => {
  let session = sessionAmong(args);
  const query: object = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === 'then') {
          return (resolve: (value: never) => unknown, reject: (reason: unknown) => unknown) =>
            fail(session).then(resolve, reject);
        }
        if (name === 'exec') return () => fail(session);
        if (name === 'session') {
          return (handed: ClientSession) => {
            session = handed;
            return query;
          };
        }
        return () => query;
      },
    }
  );
  return query;
};

/**
 * Fail the first Mongoose call that does `step`, after running its
 * `beforeFailing` inside the transaction. Every later call is real. Answers
 * the function that puts the model's calls back.
 */
export const failMongooseStepOnce = ({
  model,
  operation,
  error,
  beforeFailing,
}: FailingStep): (() => void) => {
  const stepModel = dataModel(model);
  let failed = false;
  const fail = async (session?: ClientSession): Promise<never> => {
    await beforeFailing(readersThrough(session));
    throw error;
  };
  const spies = (CALLS_FOR.get(operation) ?? []).map((name) => {
    const real: unknown = Reflect.get(stepModel, name);
    if (typeof real !== 'function') throw new Error(`A ${model} model has no ${name} call`);
    const stepOrReal = (...args: unknown[]): unknown => {
      if (failed) return Reflect.apply(real, stepModel, args);
      failed = true;
      return failingQuery(args, fail);
    };
    // Safe: `name` is one of the model's calls, listed above; the stand-in
    // takes its arguments as they come and hands later calls to the real one.
    return vi.spyOn(stepModel, name as 'updateOne').mockImplementation(stepOrReal as never);
  });
  return () => {
    for (const spy of spies) spy.mockRestore();
  };
};
