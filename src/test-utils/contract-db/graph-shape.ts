/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Shape checks for a read's nested graph: what a contract spec compares
 * when the values themselves come from the seed, so the spec pins which
 * fields each level carries and that none of them is left undefined.
 */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !(value instanceof Date) && !Array.isArray(value);

/** The keys of `record`, sorted, to compare against a field list. */
export const keysOf = (record: object): string[] => Object.keys(record).sort();

/** `fields`, sorted, to compare against {@link keysOf}. */
export const fieldsOf = (...fields: string[][]): string[] => fields.flat().sort();

/**
 * The paths in `value` that hold `undefined`. A read answers `null` for a
 * field that was never stored, and `[]` for a list, as Prisma did.
 */
export const undefinedPaths = (value: unknown, path = '$'): string[] => {
  if (value === undefined) return [path];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => undefinedPaths(item, `${path}[${index}]`));
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, field]) => undefinedPaths(field, `${path}.${key}`));
};
