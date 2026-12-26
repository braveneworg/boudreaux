/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, modelNameOf, type DeleteRule, type ModelKey } from '@fakefour/data-models';

import { dataConnection } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import { runTransaction } from './transaction';

import type { ClientSession, Model, Types } from 'mongoose';

/**
 * A filter on a model's stored fields. Mongoose's own filter type does not
 * refuse an unknown field either, and through a function generic over the
 * model it is too deep for the compiler; the schemas' `strictQuery: 'throw'`
 * refuses an unknown field when the query runs.
 */
export type RecordFilter = Record<string, unknown>;

/** A record's `_id`: an ObjectId, or text for the one model keyed by text. */
type RecordId = Types.ObjectId | string;

/** A model with no document type: the rules name fields as text. */
const modelOf = (key: ModelKey): Model<RecordFilter> =>
  dataConnection().model<RecordFilter>(modelNameOf(key));

const rulesOf = (parent: ModelKey): DeleteRule[] =>
  DELETE_RULES.filter((rule) => rule.parent === parent);

/** The rows of `rule.child` that point at any of `ids`. */
const pointingAt = ({ field }: DeleteRule, ids: RecordId[]): RecordFilter => ({
  [field]: { $in: ids },
});

/** Refuse the delete while any child of a restrict rule points at it. */
const refuseIfRestricted = async (
  rules: DeleteRule[],
  ids: RecordId[],
  session: ClientSession
): Promise<void> => {
  for (const rule of rules.filter(({ rule: kind }) => kind === 'restrict')) {
    const found = await modelOf(rule.child).exists(pointingAt(rule, ids)).session(session);
    if (found) {
      throw new DataError(
        'VALIDATION',
        `Cannot delete ${rule.parent}: ${rule.child}.${rule.field} still points at it`
      );
    }
  }
};

/** Apply one rule to the rows pointing at `ids`; restricts were checked first. */
const applyRule = async (
  rule: DeleteRule,
  ids: RecordId[],
  session: ClientSession
): Promise<void> => {
  switch (rule.rule) {
    case 'cascade':
      await deleteWithin(rule.child, pointingAt(rule, ids), session);
      return;
    case 'set null':
      await modelOf(rule.child)
        .updateMany(pointingAt(rule, ids), { $set: { [rule.field]: null } })
        .session(session);
      return;
    case 'restrict':
      return;
    default: {
      const unhandled: never = rule.rule;
      throw new Error(`No delete rule of kind ${String(unhandled)}`);
    }
  }
};

/** Delete the matched records of `model` and apply each of their rules, inside `session`. */
const deleteWithin = async (
  model: ModelKey,
  filter: RecordFilter,
  session: ClientSession
): Promise<number> => {
  const matched = await modelOf(model)
    .find(filter, { _id: 1 })
    .session(session)
    .lean<Array<{ _id: RecordId }>>();
  const ids = matched.map(({ _id }) => _id);
  if (ids.length === 0) return 0;
  const rules = rulesOf(model);
  await refuseIfRestricted(rules, ids, session);
  for (const rule of rules) {
    await applyRule(rule, ids, session);
  }
  const { deletedCount } = await modelOf(model)
    .deleteMany({ _id: { $in: ids } })
    .session(session);
  return deletedCount;
};

/**
 * The one way a repository deletes records (ADR-0036): every record of
 * `model` that `filter` matches goes, and each delete rule of the package's
 * table is applied to the rows pointing at them. A cascade deletes those rows
 * by the same rules, a set null keeps them with the link `null`, and a
 * restrict refuses the whole delete with `VALIDATION` while any exist. All of
 * it happens in one transaction: the caller's when `session` is given, else
 * its own. Answers how many records of `model` went; 0 when none matched.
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
    const stored: unknown = await modelOf(model)
      .findOne({ _id: id })
      .session(session)
      .orFail()
      .lean();
    await deleteWithin(model, { _id: id }, session);
    return stored;
  });
