/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import type { BoardTopicRow } from '@/lib/types/domain/board';

/** A scrolling list's measurements. */
export interface BoardScrollBox {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

/** What a message list is showing: enough to tell what changed since it was last drawn. */
export interface BoardScrollShown {
  topicId: string;
  /** The messages on screen, the oldest first. Empty when nobody has written yet. */
  ids: readonly string[];
  /** Counts the reader's own posts: a new value asks to be taken to the newest message. */
  jumpToken: number;
}

/**
 * What happened to a message list between two draws:
 * `opened` — a topic is shown for the first time, with its messages or none;
 * `jump` — the reader posted, and wants to see it;
 * `arrived` — someone else's message appeared;
 * `older` — only what is above the messages on screen changed: earlier ones
 *   were loaded, or the first is gone;
 * `same` — anything else: no message came or went.
 */
export type BoardScrollChange = 'opened' | 'older' | 'jump' | 'arrived' | 'same';

/**
 * The messages that have appeared since a list was last drawn, in order.
 * Those above the first one it already showed are not among them: they are
 * older messages the reader asked for by scrolling up.
 *
 * @param previous - What it showed before, the oldest first. Nothing in it is
 *   known when it is empty, so all that follows has appeared.
 * @param next - What it shows now.
 */
export const boardArrivals = (previous: readonly string[], next: readonly string[]): string[] => {
  const known = new Set(previous);
  const firstKnown = next.findIndex((id) => known.has(id));

  return next.filter((id, index) => index > firstKnown && !known.has(id));
};

/** A topic's place in time, as the list of them is read. */
type DatedTopic = Pick<BoardTopicRow, 'id' | 'createdAt'>;

/**
 * The topics that have been started since a list was last drawn. The list
 * is in the order its reader chose, so where a topic stands says nothing: one
 * that rose a page, or came with the next page, was there before. It is new
 * when nothing already listed was started after it.
 */
export const boardTopicArrivals = (
  previous: readonly DatedTopic[],
  next: readonly DatedTopic[]
): string[] => {
  const newest = previous.reduce(
    (latest, { createdAt }) => (createdAt > latest ? createdAt : latest),
    ''
  );

  return next.filter(({ createdAt }) => createdAt > newest).map(({ id }) => id);
};

/** How far from the bottom still counts as at the bottom: about two lines. */
const PIN_SLACK_PX = 80;

/**
 * Tell what changed in a message list since it was last drawn.
 *
 * @param previous - What it showed before; `null` when no topic's messages were read yet.
 * @param next - What it shows now.
 */
export const boardScrollChange = (
  previous: BoardScrollShown | null,
  next: BoardScrollShown
): BoardScrollChange => {
  if (previous === null || previous.topicId !== next.topicId) {
    return 'opened';
  }

  if (previous.jumpToken !== next.jumpToken) {
    return 'jump';
  }

  // Asked before what became of the first message: a topic is read thirty
  // messages at a time, so a new one can push the oldest off the list.
  if (boardArrivals(previous.ids, next.ids).length > 0) {
    return 'arrived';
  }

  return previous.ids[0] === next.ids[0] ? 'same' : 'older';
};

/** Whether the list is at its bottom, or close enough that new messages should keep it there. */
export const isBoardScrollPinned = ({
  scrollTop,
  scrollHeight,
  clientHeight,
}: BoardScrollBox): boolean => scrollHeight - scrollTop - clientHeight <= PIN_SLACK_PX;

interface BoardScrollInput extends Omit<BoardScrollBox, 'scrollTop'> {
  change: BoardScrollChange;
  /** Whether the list was at its bottom before the change. */
  pinned: boolean;
  /** Whether the reader is doing something in a message: a thread they opened, a reply they write. */
  busy: boolean;
  /** Whether the list shows no message: there is no newest one to be at. */
  isEmpty: boolean;
}

/**
 * Where a message list should scroll to after it changed, or `null` to
 * leave it where it is. A topic opens at its newest message, or at its top
 * when nobody has written in it; the reader's own post brings them to it,
 * and so does someone else's; what changes above the messages on screen
 * takes nobody anywhere. The one reader a new message does not move is one
 * doing something above the bottom, in a message or in what heads them: the
 * list must not slide away under them.
 *
 * @returns The new `scrollTop`, or `null`.
 */
export const boardScrollTarget = ({
  change,
  pinned,
  busy,
  isEmpty,
  scrollHeight,
  clientHeight,
}: BoardScrollInput): number | null => {
  // With no messages the list is at its top: what heads it is read first.
  const bottom = isEmpty ? 0 : Math.max(0, scrollHeight - clientHeight);
  switch (change) {
    case 'opened':
    case 'jump':
      return bottom;
    case 'older':
      return null;
    case 'arrived':
      return pinned || !busy ? bottom : null;
    case 'same':
      return pinned ? bottom : null;
  }
};
