/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, type DeleteRule } from './delete-rules';
import { modelNameOf, type ModelKey } from './registry';

import type { ClientSession, Connection, Model, Types } from 'mongoose';

/**
 * Which records to remove: a filter on a model's stored fields. Mongoose's
 * own filter type does not refuse an unknown field either, and through a
 * function generic over the model it is too deep for the compiler; the
 * schemas' `strictQuery: 'throw'` refuses an unknown field when the query
 * runs.
 */
export type RecordFilter = Record<string, unknown>;

/** A record's `_id`: an ObjectId, or text for the one model keyed by text. */
type RecordId = Types.ObjectId | string;

/** How one removal runs. Both are the caller's to choose, so neither has a default. */
export interface RemovalOptions {
  /**
   * The transaction the reads and writes join, or `null` for none. It is
   * passed by hand to every query: `transactionAsyncLocalStorage` stays off
   * (ADR-0037).
   */
  session: ClientSession | null;
  /**
   * What a restrict rule does when a row still points at a record:
   * `'refuse'` throws {@link DeleteRefusedError} before anything is
   * written; `'take'` removes that row too, with whatever points at it.
   */
  onRestrict: 'refuse' | 'take';
}

/**
 * A restrict rule refused a removal. Told by its name, which survives where
 * two copies of this package are loaded and `instanceof` does not.
 */
export class DeleteRefusedError extends Error {
  override readonly name = 'DeleteRefusedError';

  /** The rule that refused. */
  readonly rule: DeleteRule;

  constructor(rule: DeleteRule) {
    super(`Cannot remove ${rule.parent}: ${rule.child}.${rule.field} still points at it`);
    this.rule = rule;
  }
}

/** One write: remove the rows `filter` matches, or clear their `cleared` link. */
interface Step {
  model: ModelKey;
  filter: RecordFilter;
  /** The link to clear; without one the rows go. */
  cleared?: string;
}

/** One removal: where it reads and writes, and how. */
interface Removal extends RemovalOptions {
  connection: Connection;
}

/** A model with no document type: the rules name fields as text. */
const modelOf = ({ connection }: Removal, key: ModelKey): Model<RecordFilter> =>
  connection.model<RecordFilter>(modelNameOf(key));

const idsOf = async (
  removal: Removal,
  model: ModelKey,
  filter: RecordFilter
): Promise<RecordId[]> => {
  const found = await modelOf(removal, model)
    .find(filter, { _id: 1 })
    .session(removal.session)
    .lean<Array<{ _id: RecordId }>>();
  return found.map(({ _id }) => _id);
};

/** The writes that take the rows `pointing` matches, and what points at them in turn. */
const takingSteps = async (
  removal: Removal,
  child: ModelKey,
  pointing: RecordFilter
): Promise<Step[]> => {
  const ids = await idsOf(removal, child, pointing);
  // By their link, not by the ids just read: outside a transaction a row
  // stored since then goes too.
  return [{ model: child, filter: pointing }, ...(await stepsBelow(removal, child, ids))];
};

const refuse = async (
  removal: Removal,
  rule: DeleteRule,
  pointing: RecordFilter
): Promise<Step[]> => {
  const found = await modelOf(removal, rule.child).exists(pointing).session(removal.session);
  if (found) throw new DeleteRefusedError(rule);
  return [];
};

/** The writes one rule asks for, once the records `ids` name are removed. */
const stepsOf = (removal: Removal, rule: DeleteRule, ids: RecordId[]): Promise<Step[]> => {
  const pointing = { [rule.field]: { $in: ids } };
  switch (rule.rule) {
    case 'cascade':
      return takingSteps(removal, rule.child, pointing);
    case 'set null':
      return Promise.resolve([{ model: rule.child, filter: pointing, cleared: rule.field }]);
    case 'restrict':
      return removal.onRestrict === 'take'
        ? takingSteps(removal, rule.child, pointing)
        : refuse(removal, rule, pointing);
    default: {
      const unhandled: never = rule.rule;
      throw new Error(`No delete rule of kind ${String(unhandled)}`);
    }
  }
};

/** The writes every rule of `parent` asks for, in the table's order. */
const stepsBelow = async (removal: Removal, parent: ModelKey, ids: RecordId[]): Promise<Step[]> => {
  if (ids.length === 0) return [];
  const steps: Step[] = [];
  for (const rule of DELETE_RULES) {
    if (rule.parent === parent) steps.push(...(await stepsOf(removal, rule, ids)));
  }
  return steps;
};

/** Carry out one step, answering how many rows it removed or changed. */
const carryOut = async (removal: Removal, { model, filter, cleared }: Step): Promise<number> => {
  const rows = modelOf(removal, model);
  if (cleared === undefined) {
    const { deletedCount } = await rows.deleteMany(filter).session(removal.session);
    return deletedCount;
  }
  const { modifiedCount } = await rows
    .updateMany(filter, { $set: { [cleared]: null } })
    .session(removal.session);
  return modifiedCount;
};

/**
 * Remove the records of `model` that `filter` matches, applying every delete
 * rule (ADR-0036) to the rows that point at them, and to the rows those
 * cascades remove in turn.
 *
 * Every rule is read before the first write, so a refusal has written
 * nothing. Then the records go first, and the rows that point at them go, or
 * lose their link, by that link.
 *
 * @param connection the caller's own connection, with the models bound to
 *   it ({@link bindModels}). The package holds none.
 * @param options the session to join and what a restrict rule does. A
 *   transaction is the caller's to open: without one, a write that fails
 *   part way leaves the earlier ones in place.
 * @returns how many records of `model` were removed: 0 when none matched.
 * @throws DeleteRefusedError when a restrict rule refuses, under
 *   `onRestrict: 'refuse'`. Anything Mongoose or the driver throws comes
 *   through as it is.
 */
export const applyDeleteRules = async (
  connection: Connection,
  model: ModelKey,
  filter: RecordFilter,
  options: RemovalOptions
): Promise<number> => {
  const removal: Removal = { ...options, connection };
  const ids = await idsOf(removal, model, filter);
  if (ids.length === 0) return 0;
  const below = await stepsBelow(removal, model, ids);
  const removed = await carryOut(removal, { model, filter: { _id: { $in: ids } } });
  for (const step of below) await carryOut(removal, step);
  return removed;
};
