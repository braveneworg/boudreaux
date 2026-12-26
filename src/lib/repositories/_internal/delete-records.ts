/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  applyDeleteRules,
  modelNameOf,
  type ModelKey,
  type RecordFilter,
} from '@fakefour/data-models';

import { dataConnection } from '@/lib/mongoose';

import { runTransaction } from './transaction';

import type { ClientSession } from 'mongoose';

/** The schema package's walk, on the application's connection, refusing where a rule restricts. */
const deleteWithin = (
  model: ModelKey,
  filter: RecordFilter,
  session: ClientSession
): Promise<number> =>
  applyDeleteRules(dataConnection(), model, filter, { session, onRestrict: 'refuse' });

/**
 * The one way a repository deletes records (ADR-0036): every record of
 * `model` that `filter` matches goes, and the schema package applies each
 * delete rule of its table to the rows pointing at them. A cascade deletes
 * those rows by the same rules, a set null keeps them with the link `null`,
 * and a restrict refuses the whole delete while any exist: the package's
 * `DeleteRefusedError`, which the repository's edge answers as
 * `VALIDATION`. All of it happens in one transaction: the caller's when
 * `session` is given, else its own. Answers how many records of `model`
 * went; 0 when none matched.
 */
export const deleteRecords = (
  model: ModelKey,
  filter: RecordFilter,
  session?: ClientSession
): Promise<number> =>
  session
    ? deleteWithin(model, filter, session)
    : runTransaction((own) => deleteWithin(model, filter, own));

/**
 * Delete the one record of `model` with the id by {@link deleteRecords}'s
 * rules, in a transaction of its own, answering it as it was stored. With
 * no such record it rejects, and the repository's edge answers NOT_FOUND.
 */
export const deleteRecord = (model: ModelKey, id: string): Promise<unknown> =>
  runTransaction(async (session) => {
    const stored: unknown = await dataConnection()
      .model(modelNameOf(model))
      .findOne({ _id: id })
      .session(session)
      .orFail()
      .lean();
    await deleteWithin(model, { _id: id }, session);
    return stored;
  });
