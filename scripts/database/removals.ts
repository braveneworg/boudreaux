/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { DELETE_RULES, modelNameOf, type ModelKey } from '@fakefour/data-models';

import type { Connection, Model, Types } from 'mongoose';

type StoredFilter = Record<string, unknown>;
type RowId = Types.ObjectId | string;

/** What a removal does about a row that forbids it: refuse, or take that row too. */
export type OnRestrict = 'refuse' | 'take';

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
  connection: Connection,
  model: ModelKey,
  filter: StoredFilter
): Promise<RowId[]> => {
  const rows = await modelOf(connection, model)
    .find(filter, { _id: 1 })
    .lean<Array<{ _id: RowId }>>();
  return rows.map(({ _id }) => _id);
};

/** Every write the removal needs, a parent before the rows that point at it. */
const planOf = async (
  connection: Connection,
  model: ModelKey,
  filter: StoredFilter,
  onRestrict: OnRestrict
): Promise<Step[]> => {
  const ids = await idsOf(connection, model, filter);
  if (ids.length === 0) return [];
  const steps: Step[] = [{ model, filter: { _id: { $in: ids } } }];
  for (const { child, field, rule } of DELETE_RULES.filter(({ parent }) => parent === model)) {
    const pointing = { [field]: { $in: ids } };
    if (rule === 'set null') {
      steps.push({ model: child, filter: pointing, cleared: field });
      continue;
    }
    if (rule === 'restrict' && onRestrict === 'refuse') {
      const found = await modelOf(connection, child).exists(pointing);
      if (found) throw new Error(`Cannot remove ${model}: ${child}.${field} still points at it`);
      continue;
    }
    steps.push({ model: child, filter: pointing });
    steps.push(...(await planOf(connection, child, pointing, onRestrict)));
  }
  return steps;
};

/**
 * Remove the rows matched and the rows that point at them, by the delete
 * rules of the schema package. A refusal is found before anything is written.
 * The parent goes first: a child the application's background work stores
 * meanwhile goes with the rest, where the other order would leave the parent.
 */
export const removeRows = async (
  connection: Connection,
  model: ModelKey,
  filter: StoredFilter,
  onRestrict: OnRestrict
): Promise<void> => {
  for (const step of await planOf(connection, model, filter, onRestrict)) {
    const stored = modelOf(connection, step.model);
    if (step.cleared) await stored.updateMany(step.filter, { $set: { [step.cleared]: null } });
    else await stored.deleteMany(step.filter);
  }
};
