/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Places one request inside another, for the specs of a lock whose unlocked
 * window is too narrow to time: between a read and the delete that follows
 * it. The delete is the real one, sent once the placed request has ended.
 * See docs/lessons/testing/a-race-narrower-than-a-millisecond-is-placed-not-timed.md.
 */

import { dataModel } from '@/lib/mongoose';

import type { ContractModel } from './stored-rows';

/**
 * Run a write, with `placed` run to its end just before the write's first
 * `deleteOne` on a model is sent.
 *
 * @param model - The model the write deletes from. The write must only
 *   await that delete: a call chained on it is not carried over.
 * @returns What the write answered.
 */
export const withRequestBeforeDelete = async <T>(
  model: ContractModel,
  placed: () => Promise<unknown>,
  write: () => Promise<T>
): Promise<T> => {
  const rows = dataModel(model);
  const real: unknown = Reflect.get(rows, 'deleteOne');
  if (typeof real !== 'function') throw new Error(`A ${model} model has no deleteOne call`);
  const deleteAfter = (...args: unknown[]): unknown =>
    placed().then(() => Reflect.apply(real, rows, args));
  // Safe: the stand-in takes the delete's arguments as they come and hands
  // them to the real call, whose result is awaited the same way.
  const spy = vi.spyOn(rows, 'deleteOne').mockImplementationOnce(deleteAfter as never);
  try {
    return await write();
  } finally {
    spy.mockRestore();
  }
};
