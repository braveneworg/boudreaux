/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Each row joined to the record it names, in the rows' order. A row whose
 * record was not found is left out: a related record that is not stored
 * hides the row that names it, and does not fail the read.
 *
 * @param records - The records read for these rows, by id.
 * @param idOf - The id of the record a row names.
 * @param join - Makes the joined row.
 */
export const joinRows = <T, R, J>(
  rows: readonly T[],
  records: ReadonlyMap<string, R>,
  idOf: (row: T) => string,
  join: (row: T, record: R) => J
): J[] =>
  rows.flatMap((row) => {
    const record = records.get(idOf(row));
    return record === undefined ? [] : [join(row, record)];
  });
