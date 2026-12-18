/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { inTrendingOrder, rankTrending } from './board-trending';

describe('rankTrending', () => {
  it('adds a topic’s messages and votes, the most active first', () => {
    expect(
      rankTrending(
        [
          { topicId: 'a', count: 2 },
          { topicId: 'b', count: 5 },
        ],
        [
          { topicId: 'a', count: 4 },
          { topicId: 'c', count: 1 },
        ],
        10
      )
    ).toEqual(['a', 'b', 'c']);
  });

  it('puts the newer topic first when two are as active', () => {
    // Ids rise in the order topics were started.
    expect(
      rankTrending(
        [
          { topicId: 'a1', count: 3 },
          { topicId: 'a2', count: 3 },
        ],
        [],
        10
      )
    ).toEqual(['a2', 'a1']);
  });

  it('keeps only the limit', () => {
    expect(
      rankTrending(
        [
          { topicId: 'a', count: 1 },
          { topicId: 'b', count: 2 },
          { topicId: 'c', count: 3 },
        ],
        [],
        2
      )
    ).toEqual(['c', 'b']);
  });

  it('ranks nothing when nothing happened', () => {
    expect(rankTrending([], [], 10)).toEqual([]);
  });
});

describe('inTrendingOrder', () => {
  it('puts rows in the order of the ranking', () => {
    expect(inTrendingOrder([{ id: 'a' }, { id: 'b' }, { id: 'c' }], ['c', 'a', 'b'])).toEqual([
      { id: 'c' },
      { id: 'a' },
      { id: 'b' },
    ]);
  });

  it('leaves the input as it was', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];

    inTrendingOrder(rows, ['b', 'a']);

    expect(rows).toEqual([{ id: 'a' }, { id: 'b' }]);
  });
});
