/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Places one request inside another, for the specs of a lock whose unlocked
 * window is too narrow to time: between a read and the write that follows
 * it. The write is the real one, sent once the placed request has ended.
 * See docs/lessons/testing/a-race-narrower-than-a-millisecond-is-placed-not-timed.md.
 */

import { dataModel } from '@/lib/mongoose';

import type { ContractModel } from './stored-rows';

/** The model calls a request can be placed before. */
type PlacedBefore = 'deleteOne' | 'updateOne';

/**
 * Run a write, with `placed` run to its end just before the write's first
 * call of one kind on a model is sent. Every later call goes straight
 * through, the placed request's own included.
 *
 * @param model - The model the write calls. The write must only await that
 *   call: a call chained on it is not carried over.
 * @returns What the write answered.
 */
const withRequestBefore = async <T>(
  model: ContractModel,
  call: PlacedBefore,
  placed: () => Promise<unknown>,
  write: () => Promise<T>
): Promise<T> => {
  const rows = dataModel(model);
  const real: unknown = Reflect.get(rows, call);
  if (typeof real !== 'function') throw new Error(`A ${model} model has no ${call} call`);
  const callAfter = (...args: unknown[]): unknown =>
    placed().then(() => Reflect.apply(real, rows, args));
  // Safe: the stand-in takes the call's arguments as they come and hands
  // them to the real call, whose result is awaited the same way.
  const spy = vi.spyOn(rows, call).mockImplementationOnce(callAfter as never);
  try {
    return await write();
  } finally {
    spy.mockRestore();
  }
};

/** Run a write, with `placed` run to its end just before its first `deleteOne` on a model. */
export const withRequestBeforeDelete = <T>(
  model: ContractModel,
  placed: () => Promise<unknown>,
  write: () => Promise<T>
): Promise<T> => withRequestBefore(model, 'deleteOne', placed, write);

/** Run a write, with `placed` run to its end just before its first `updateOne` on a model. */
export const withRequestBeforeUpdate = <T>(
  model: ContractModel,
  placed: () => Promise<unknown>,
  write: () => Promise<T>
): Promise<T> => withRequestBefore(model, 'updateOne', placed, write);
