/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readFullPage } from './read-full-page';

/** A stored list, and a read of it that keeps the skip and limit it was given. */
const listOf = (stored: string[]) => {
  const asked: Array<[skip: number, limit: number]> = [];
  const read = async (skip: number, limit: number): Promise<string[]> => {
    asked.push([skip, limit]);
    return stored.slice(skip, skip + limit);
  };
  return { asked, read };
};

/** Keeps every row but the ones named `gone`. */
const shown = async (rows: string[]): Promise<string[]> => rows.filter((row) => row !== 'gone');

describe('readFullPage', () => {
  it('reads once when no row is left out', async () => {
    const { asked, read } = listOf(['a', 'b', 'c']);

    expect(await readFullPage({ skip: 0, take: 2 }, read, shown)).toEqual(['a', 'b']);
    expect(asked).toEqual([[0, 2]]);
  });

  it('reads on for the rows it left out, and answers no more than asked', async () => {
    const { asked, read } = listOf(['a', 'gone', 'b', 'c', 'd']);

    expect(await readFullPage({ skip: 0, take: 2 }, read, shown)).toEqual(['a', 'b']);
    expect(asked).toEqual([
      [0, 2],
      [2, 2],
    ]);
  });

  it('reads past a whole page of rows left out', async () => {
    const { read } = listOf(['gone', 'gone', 'gone', 'a']);

    expect(await readFullPage({ skip: 0, take: 2 }, read, shown)).toEqual(['a']);
  });

  it('stops at the end of the list', async () => {
    const { asked, read } = listOf(['a', 'gone', 'b']);

    expect(await readFullPage({ skip: 1, take: 3 }, read, shown)).toEqual(['b']);
    expect(asked).toEqual([[1, 3]]);
  });

  it('reads nothing for a page of none', async () => {
    const { asked, read } = listOf(['a']);

    expect(await readFullPage({ skip: 0, take: 0 }, read, shown)).toEqual([]);
    expect(asked).toEqual([]);
  });
});
