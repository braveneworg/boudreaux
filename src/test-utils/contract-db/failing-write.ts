/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isDeepStrictEqual } from 'node:util';

import { readDocuments } from './contract-database';
import {
  withFailingTransactionStep,
  type ReadRows,
  type StepOperation,
} from './library-transactions';

import type { RowMatch } from './documents';
import type { ContractModel } from './stored-rows';
import type { Document } from 'mongodb';

/** Rows of one model that a write may touch. */
type RowPlace = {
  [M in ContractModel]: { model: M; match: RowMatch<M> };
}[ContractModel];

/** A write, the step of its transaction to fail, and every row it may touch. */
interface FailingWrite {
  step: { model: ContractModel; operation: StepOperation };
  places: RowPlace[];
  write: () => Promise<unknown>;
}

/** What a write that failed part-way did. */
interface FailedWrite {
  /** Whether the write failed with the failure injected at the step, and no other. */
  stoppedAtStep: boolean;
  /** Whether the transaction had already changed a row when the step was reached. */
  wroteBeforeStep: boolean;
  /** Every document in its places, before the write and after it. */
  before: Document[][];
  after: Document[][];
}

const documentsIn = (places: RowPlace[]): Promise<Document[][]> =>
  Promise.all(places.map(({ model, match }) => readDocuments<ContractModel>(model, match)));

// One read at a time: a transaction's operations share one session.
const rowsIn = async (places: RowPlace[], read: ReadRows): Promise<object[][]> => {
  const rows: object[][] = [];
  for (const { model, match } of places) {
    rows.push(await read<ContractModel>(model, match));
  }
  return rows;
};

/** The error at the bottom of a `cause` chain: what a repository's error was made from. */
const rootOf = (error: unknown): unknown =>
  error instanceof Error && error.cause !== undefined ? rootOf(error.cause) : error;

/**
 * Run a write whose transaction fails at one step, and report whether it
 * reached that step, whether it had written by then, and what it left. A case
 * that had written nothing proves no rollback, so a spec asserts that too.
 */
const runFailingWrite = async ({ step, places, write }: FailingWrite): Promise<FailedWrite> => {
  const injected = new Error('the step fails');
  const before = await documentsIn(places);
  let wroteBeforeStep = false;
  let failure: unknown = null;

  await withFailingTransactionStep(
    {
      ...step,
      error: injected,
      // The committed rows are read at the step, by the library the write
      // uses: rows read by two libraries never compare equal.
      beforeFailing: async ({ readRows, readCommittedRows }) => {
        wroteBeforeStep = !isDeepStrictEqual(
          await rowsIn(places, readRows),
          await rowsIn(places, readCommittedRows)
        );
      },
    },
    write
  ).catch((error: unknown) => {
    failure = error;
  });

  return {
    stoppedAtStep: rootOf(failure) === injected,
    wroteBeforeStep,
    before,
    after: await documentsIn(places),
  };
};

/** A write to fail part-way, by what it is. */
export interface RollbackCase {
  name: string;
  /** Store the rows the write needs, and say how to run it and where to fail it. */
  prepare: () => Promise<FailingWrite>;
}

/** One test per case: the write fails at its step, after it has written, and leaves every row as it was. */
export const itUndoesEach = (cases: RollbackCase[]): void => {
  it.each(cases)('undoes $name', async ({ prepare }) => {
    const run = await runFailingWrite(await prepare());

    expect({ stoppedAtStep: run.stoppedAtStep, wroteBeforeStep: run.wroteBeforeStep }).toEqual({
      stoppedAtStep: true,
      wroteBeforeStep: true,
    });
    expect(run.after).toEqual(run.before);
  });
};
