/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardReadingShift } from './board-list-layout';

import type { BoardListLayout } from './board-list-layout';

const layout = (covered: number, tops: Array<[string, number]>): BoardListLayout => ({
  covered,
  tops: new Map(tops),
});

// A header of 100px over the list, and three messages under it.
const before = layout(100, [
  ['m1', 140],
  ['m2', 340],
  ['m3', 540],
]);

describe('boardReadingShift', () => {
  it('is how far the message being read has moved', () => {
    const after = layout(100, [
      ['m1', 200],
      ['m2', 400],
      ['m3', 600],
    ]);

    expect(boardReadingShift(before, after, 300)).toBe(60);
  });

  it('is of a message above that is gone, as far as it was tall', () => {
    const after = layout(100, [
      ['m1', 140],
      ['m3', 340],
    ]);

    expect(boardReadingShift(before, after, 500)).toBe(-200);
  });

  it('is nothing when a message opened out under its own beginning', () => {
    const after = layout(100, [
      ['m1', 140],
      ['m2', 340],
      ['m3', 900],
    ]);

    expect(boardReadingShift(before, after, 300)).toBe(0);
  });

  it('is nothing when the header that stays over the list is what grew', () => {
    const after = layout(160, [
      ['m1', 200],
      ['m2', 400],
      ['m3', 600],
    ]);

    // As much more is covered as the messages have moved down.
    expect(boardReadingShift(before, after, 300)).toBe(0);
  });

  it('is null for a reader who is still on what heads the messages', () => {
    const after = layout(160, [
      ['m1', 200],
      ['m2', 400],
      ['m3', 600],
    ]);

    expect(boardReadingShift(before, after, 0)).toBeNull();
  });
});
