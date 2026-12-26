/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { coveredAtTop } from './board-glide';
import { boardRowTop, boardRowTops } from './board-rows';

/** Where a list is scrolled to at its bottom. */
export const bottomOfList = ({ scrollHeight, clientHeight }: HTMLElement): number =>
  Math.max(0, scrollHeight - clientHeight);

/**
 * Where a list was scrolled to before what is in it changed. One that got
 * shorter than that has been pulled up to its new end by the browser, and
 * its reader was still further down.
 *
 * @param lastTop - Where it was last seen scrolled to.
 */
export const scrolledBefore = (list: HTMLElement, lastTop: number): number =>
  // Browsers scroll by fractions of a pixel and tell heights in whole ones.
  list.scrollTop >= bottomOfList(list) - 1 ? Math.max(list.scrollTop, lastTop) : list.scrollTop;

/** The room left over a message that is shown from its top. */
const ABOVE_PX = 12;

/**
 * Where to go for a message: the bottom of the list, or the message's top
 * when it is longer than the list shows at once, so it is read from its start.
 */
export const placeInList = (viewport: HTMLElement, messageId: string | undefined): number => {
  const bottom = bottomOfList(viewport);
  const top = messageId === undefined ? null : boardRowTop(viewport, messageId);

  return top === null ? bottom : Math.min(bottom, top - coveredAtTop(viewport) - ABOVE_PX);
};

/** Where the messages of a list sit, to tell later how far they have moved. */
export interface BoardListLayout {
  /** How far down the list each message begins, in order. */
  tops: ReadonlyMap<string, number>;
  /** How much of the top of the list is under what stays over it. */
  covered: number;
}

/** Measure a list as it is now. */
export const boardListLayout = (list: HTMLElement): BoardListLayout => ({
  tops: boardRowTops(list),
  covered: coveredAtTop(list),
});

/**
 * How far to scroll a list for its reader to see the message they were on
 * where they saw it: the last one still there that began above what they
 * could see. Growth of a header that stays over the list is no move: it
 * pushes the messages down by as much as it covers.
 *
 * @param before - The list as its reader last saw it.
 * @param after - The list now.
 * @param scrollTop - Where it is scrolled to.
 * @returns The distance, or `null` for a reader still on what heads the messages.
 */
export const boardReadingShift = (
  before: BoardListLayout,
  after: BoardListLayout,
  scrollTop: number
): number | null => {
  const seenFrom = scrollTop + before.covered;
  const readAt = [...before.tops].findLast(([id, top]) => top <= seenFrom && after.tops.has(id));
  if (readAt === undefined) {
    return null;
  }

  const [id, top] = readAt;

  return (after.tops.get(id) ?? 0) - top - (after.covered - before.covered);
};
