/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Which rows of a sorted list a page holds. */
interface PageRange {
  skip: number;
  take: number;
}

/**
 * A page of rows, filled past those that `show` leaves out. A row whose
 * author is not stored is not shown, and a caller takes a short page for the
 * last one, so the read goes on until the page is full or the list ends.
 *
 * `skip` counts stored rows. After a page that read on, the next offset page
 * may repeat a row, as it does when a row is added between two pages.
 *
 * @param read - Reads stored rows from an offset, no more than a limit.
 * @param show - The rows to answer, in order, without those left out.
 */
export const readFullPage = async <S, T>(
  { skip, take }: PageRange,
  read: (skip: number, limit: number) => Promise<S[]>,
  show: (stored: S[]) => Promise<T[]>
): Promise<T[]> => {
  const rows: T[] = [];
  let offset = skip;
  let atEnd = false;
  // A page of none reads nothing: MongoDB would take a limit of 0 for no limit.
  while (rows.length < take && !atEnd) {
    const stored = await read(offset, take);
    rows.push(...(await show(stored)));
    offset += stored.length;
    atEnd = stored.length < take;
  }
  return rows.slice(0, take);
};
