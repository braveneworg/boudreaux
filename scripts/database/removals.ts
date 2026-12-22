/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, modelNameOf, type DeleteRule, type ModelKey } from '@fakefour/data-models';

import type { ClientSession, Connection, Model, Types } from 'mongoose';

type StoredFilter = Record<string, unknown>;
type RowId = Types.ObjectId | string;

/** Where a removal reads and writes, and what it does about a row that forbids it. */
interface Removal {
  connection: Connection;
  /** The transaction it runs in, if it runs in one. */
  session: ClientSession | null;
  /** Refuse while such a row exists, or take that row too. */
  onRestrict: 'refuse' | 'take';
}

/** One write of a removal: the rows of a model that go, or whose link is cleared. */
interface Step {
  model: ModelKey;
  filter: StoredFilter;
  /** The link to clear; without one the rows go. */
  cleared?: string;
}

const modelOf = (connection: Connection, key: ModelKey): Model<StoredFilter> =>
  connection.model<StoredFilter>(modelNameOf(key));

const idsOf = async (
  { connection, session }: Removal,
  model: ModelKey,
  filter: StoredFilter
): Promise<RowId[]> => {
  const rows = await modelOf(connection, model)
    .find(filter, { _id: 1 })
    .session(session)
    .lean<Array<{ _id: RowId }>>();
  return rows.map(({ _id }) => _id);
};

/** What one rule asks for of the rows that point at those removed. */
const stepsOf = async (
  removal: Removal,
  { parent, child, field, rule }: DeleteRule,
  ids: RowId[]
): Promise<Step[]> => {
  const { connection, session, onRestrict } = removal;
  const pointing = { [field]: { $in: ids } };
  const taken = async (): Promise<Step[]> => [
    { model: child, filter: pointing },
    ...(await planOf(removal, child, pointing)),
  ];
  switch (rule) {
    case 'cascade':
      return taken();
    case 'set null':
      return [{ model: child, filter: pointing, cleared: field }];
    case 'restrict': {
      if (onRestrict === 'take') return taken();
      const found = await modelOf(connection, child).exists(pointing).session(session);
      if (found) throw new Error(`Cannot remove ${parent}: ${child}.${field} still points at it`);
      return [];
    }
    default: {
      const unhandled: never = rule;
      throw new Error(`No delete rule of kind ${String(unhandled)}`);
    }
  }
};

/** Every write the removal needs, a parent before the rows that point at it. */
const planOf = async (removal: Removal, model: ModelKey, filter: StoredFilter): Promise<Step[]> => {
  const ids = await idsOf(removal, model, filter);
  if (ids.length === 0) return [];
  const steps: Step[] = [{ model, filter: { _id: { $in: ids } } }];
  for (const rule of DELETE_RULES.filter(({ parent }) => parent === model)) {
    steps.push(...(await stepsOf(removal, rule, ids)));
  }
  return steps;
};

const carryOut = async (removal: Removal, model: ModelKey, filter: StoredFilter): Promise<void> => {
  const { connection, session } = removal;
  for (const step of await planOf(removal, model, filter)) {
    const stored = modelOf(connection, step.model);
    if (step.cleared) {
      await stored.updateMany(step.filter, { $set: { [step.cleared]: null } }).session(session);
    } else {
      await stored.deleteMany(step.filter).session(session);
    }
  }
};

/**
 * Remove the rows matched, and what points at them, by the delete rules of
 * the schema package, in one transaction.
 *
 * @throws When a rule forbids it. Nothing is removed then.
 */
export const removeRows = async (
  connection: Connection,
  model: ModelKey,
  filter: StoredFilter
): Promise<void> => {
  await connection.transaction((session) =>
    carryOut({ connection, session, onRestrict: 'refuse' }, model, filter)
  );
};

/**
 * Remove the rows matched and every row that points at them, one that forbids
 * it too. In no transaction, and the parent first: a row the application's
 * background work stores meanwhile goes with the rest. A transaction would
 * not see it.
 */
export const purgeRows = (
  connection: Connection,
  model: ModelKey,
  filter: StoredFilter
): Promise<void> => carryOut({ connection, session: null, onRestrict: 'take' }, model, filter);
