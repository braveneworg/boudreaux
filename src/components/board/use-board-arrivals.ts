/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { useLayoutEffect, useRef } from 'react';

/** What a list showed when it was last drawn. */
interface Drawn<Row> {
  listKey: string;
  rows: readonly Row[];
}

interface BoardArrivalsOptions<Row> {
  /** Which list this is. Another list, or another order of it, is not an arrival. */
  listKey: string;
  /** What it shows; `null` while that is loading. */
  rows: readonly Row[] | null;
  /** The ids of the rows that have appeared between two draws of one list. */
  arrived: (before: readonly Row[], now: readonly Row[]) => string[];
  /** Told of each, before the browser paints it. */
  onArrive: (id: string) => void;
}

/**
 * Tells a list which of its rows have just appeared, so that they can be
 * brought in. Nothing has arrived when a list is first drawn, when another
 * takes its place, or when it finished loading: those rows were there all
 * along, and a page of them sliding in at once would only be in the way.
 */
export const useBoardArrivals = <Row>({
  listKey,
  rows,
  arrived,
  onArrive,
}: BoardArrivalsOptions<Row>): void => {
  const drawn = useRef<Drawn<Row> | null>(null);

  // After every draw: it compares with what the last one showed, and that is quick.
  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = rows === null ? null : { listKey, rows };
    if (rows !== null && before !== null && before.listKey === listKey) {
      arrived(before.rows, rows).forEach((id) => {
        onArrive(id);
      });
    }
  });
};
