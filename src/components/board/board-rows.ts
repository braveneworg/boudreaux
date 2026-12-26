/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** A message as the list draws it. */
const ROW = 'data-board-message';

/** The row of one message in a list, or `null` when it is not drawn. */
export const boardRow = (list: HTMLElement, messageId: string): HTMLElement | null =>
  list.querySelector<HTMLElement>(`[${ROW}="${CSS.escape(messageId)}"]`);

/** Adds to a place on screen to say how far down a list it is. */
const originOf = (list: HTMLElement): number => list.scrollTop - list.getBoundingClientRect().top;

/** How far down the list a message's row sits, or `null` when it is not drawn. */
export const boardRowTop = (list: HTMLElement, messageId: string): number | null => {
  const row = boardRow(list, messageId);

  return row && row.getBoundingClientRect().top + originOf(list);
};

/** How far down the list each message sits. */
export const boardRowTops = (list: HTMLElement): ReadonlyMap<string, number> => {
  const origin = originOf(list);

  return new Map(
    [...list.querySelectorAll(`[${ROW}]`)].map((row) => [
      row.getAttribute(ROW) ?? '',
      row.getBoundingClientRect().top + origin,
    ])
  );
};

/**
 * How far the message being read has moved down the list since its rows were
 * measured: the last one that begins above a place in it. None does while
 * its reader is still on what heads the messages, and they have not moved.
 *
 * @param before - How far down each message sat, in order.
 * @param after - How far down each sits now.
 * @param place - The place in the list its reader is at, before the change.
 */
export const boardRowShift = (
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
  place: number
): number => {
  const readAt = [...before].findLast(([id, top]) => top <= place && after.has(id));

  return readAt === undefined ? 0 : (after.get(readAt[0]) ?? 0) - readAt[1];
};
