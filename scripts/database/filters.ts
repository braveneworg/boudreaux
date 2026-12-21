/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Row } from '@/lib/repositories/_internal/stored-rows';

import type { ModelKey } from '@fakefour/data-models';

/** What a filter may ask of one field: a value, or MongoDB's own operators. */
type Condition<V> =
  | V
  | {
      $in?: readonly V[];
      $ne?: V;
      $lt?: V;
      $gte?: V;
      $regex?: string | RegExp;
    };

/** Which rows to reach, by the names their fields are stored under: an id is `_id`. */
export type RowFilter<K extends ModelKey> = {
  [F in Exclude<keyof Row<K>, 'id'>]?: Condition<Row<K>[F]>;
} & { _id?: Condition<string> };

/** The filter that reaches every row of a model, which an empty one is refused for. */
export const EVERY_ROW = Object.freeze({});

const leavesUnset = (condition: unknown): boolean =>
  condition === undefined ||
  (typeof condition === 'object' &&
    condition !== null &&
    Object.values(condition).some((value) => value === undefined));

/**
 * The filter, once it is known to name what it reaches. An id a failed setup
 * never assigned would otherwise reach rows that are not the caller's.
 *
 * @throws When the filter names no field, or names one without a value.
 */
export const requireNamed = (model: ModelKey, filter: object): Record<string, unknown> => {
  const named = Object.entries(filter);
  if (named.length === 0 && filter !== EVERY_ROW) {
    throw new Error(`A filter on ${model} names no field, so it would reach every row`);
  }
  const unset = named.find(([, condition]) => leavesUnset(condition));
  if (unset) throw new Error(`A filter names ${model}.${unset[0]} without a value`);
  return Object.fromEntries(named);
};
