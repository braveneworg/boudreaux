/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { shapeOf, type RowMatch } from './documents';
import { delegateOf, toWhere } from './library-delegate';

import type { ContractModel } from './stored-rows';

/** Every row matched, in id order, as the library hands it back. */
export type ReadRows = <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
) => Promise<Array<{ id: string }>>;

/** The ids of every row matched, in id order. */
export type ReadRowIds = <M extends ContractModel>(
  model: M,
  match: RowMatch<M>
) => Promise<string[]>;

type TransactionClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const readRowsIn =
  (client: object): ReadRows =>
  (model, match) =>
    delegateOf(client, model).findMany({
      where: toWhere(model, match),
      // A model keyed by text has no `id`, only that key.
      orderBy: { [shapeOf(model).textId ?? 'id']: 'asc' },
    });

const readRowIdsIn =
  (client: object): ReadRowIds =>
  async (model, match) =>
    (await readRowsIn(client)(model, match)).map(({ id }) => id);

/** Every committed row matched, to compare with what an open transaction sees. */
export const readRowsThroughLibrary: ReadRows = readRowsIn(prisma);

/**
 * What a failing step does, in the words the specs use. They are Prisma's
 * today; another library's module maps each to its own call, so the specs
 * stay as they are.
 */
export type StepOperation = 'count' | 'create' | 'createMany' | 'delete' | 'update' | 'updateMany';

/** Reads through the open transaction, which sees what it has written and not committed. */
interface TransactionReaders {
  readRowIds: ReadRowIds;
  readRows: ReadRows;
}

interface FailingStep {
  /** The model the failing step writes. */
  model: ContractModel;
  /** What the failing step does to it. */
  operation: StepOperation;
  /** What the step rejects with. */
  error: Error;
  /** Runs in place of the step, inside the transaction, before it rejects. */
  beforeFailing: (readers: TransactionReaders) => Promise<void>;
}

/** The transaction client with one step that rejects. */
const withFailingStep = (
  tx: TransactionClient,
  { model, operation, error, beforeFailing }: FailingStep
): TransactionClient =>
  new Proxy(tx, {
    get: (target, key) =>
      key === model
        ? new Proxy(delegateOf(target, model), {
            get: (delegate, name) =>
              name === operation
                ? async () => {
                    await beforeFailing({
                      readRowIds: readRowIdsIn(target),
                      readRows: readRowsIn(target),
                    });
                    throw error;
                  }
                : Reflect.get(delegate, name),
          })
        : Reflect.get(target, key),
  });

/**
 * Run a write whose first transaction fails at one step. Every other step is
 * real, and so is the rollback: it is the database's own.
 */
export const withFailingTransactionStep = async <T>(
  step: FailingStep,
  write: () => Promise<T>
): Promise<T> => {
  const transaction = prisma.$transaction.bind(prisma);
  // Safe: the repositories only ever pass `$transaction` a function, and the
  // stand-in hands that function to the real one.
  const failing = vi
    .spyOn(prisma, '$transaction')
    .mockImplementationOnce(((run: (tx: TransactionClient) => Promise<unknown>) =>
      transaction((tx) => run(withFailingStep(tx, step)))) as typeof prisma.$transaction);
  try {
    return await write();
  } finally {
    failing.mockRestore();
  }
};
