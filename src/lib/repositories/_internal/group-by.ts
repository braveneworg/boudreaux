/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Group `items` by the key each one gives, keeping their order within a
 * group; an item whose key is null is left out. How a repository attaches
 * the rows of one query for many records to each record it read.
 */
export const groupBy = <T>(
  items: readonly T[],
  keyOf: (item: T) => string | null
): Map<string, T[]> => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
};
