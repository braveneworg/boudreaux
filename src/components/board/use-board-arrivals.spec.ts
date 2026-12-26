// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import { boardArrivals } from '@/lib/board/board-scroll';

import { useBoardArrivals } from './use-board-arrivals';

const onArrive = vi.fn();

/** A list drawn once for each of these, in turn. */
const draw = (...lists: Array<{ listKey: string; rows: string[] | null }>): void => {
  const [first, ...rest] = lists;
  const { rerender } = renderHook(
    (list: { listKey: string; rows: string[] | null }) =>
      useBoardArrivals({ ...list, arrived: boardArrivals, onArrive }),
    { initialProps: first ?? { listKey: '', rows: null } }
  );
  rest.forEach((list) => {
    rerender(list);
  });
};

describe('useBoardArrivals', () => {
  it('tells of a row that appeared, once', () => {
    draw(
      { listKey: 't1', rows: ['m1'] },
      { listKey: 't1', rows: ['m1', 'm2'] },
      { listKey: 't1', rows: ['m1', 'm2'] }
    );

    expect(onArrive.mock.calls).toEqual([['m2']]);
  });

  it('tells of the first row of a list that was read and empty', () => {
    draw({ listKey: 't1', rows: [] }, { listKey: 't1', rows: ['m1'] });

    expect(onArrive.mock.calls).toEqual([['m1']]);
  });

  it.each([
    ['a list first drawn', [{ listKey: 't1', rows: ['m1'] }]],
    [
      'a list that finished loading',
      [
        { listKey: 't1', rows: null },
        { listKey: 't1', rows: ['m1'] },
      ],
    ],
    [
      'another list in its place',
      [
        { listKey: 't1', rows: ['m1'] },
        { listKey: 't2', rows: ['m1', 'm2'] },
      ],
    ],
  ])('takes nothing in %s for an arrival', (_what, lists) => {
    draw(...lists);

    expect(onArrive).not.toHaveBeenCalled();
  });
});
