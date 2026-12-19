/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A scrolling list's measurements. */
export interface BoardScrollBox {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

/** What a message list is showing: enough to tell what changed since it was last drawn. */
export interface BoardScrollShown {
  topicId: string;
  /** The oldest message on screen. */
  firstId: string;
  /** Counts the reader's own posts: a new value asks for a jump to the newest message. */
  jumpToken: number;
}

/**
 * What happened to a message list between two draws:
 * `opened` — a topic's messages are shown for the first time;
 * `older` — earlier messages were loaded above the ones on screen;
 * `jump` — the reader posted, and wants to see it;
 * `newer` — anything else: messages arrived below, or nothing moved.
 */
export type BoardScrollChange = 'opened' | 'older' | 'jump' | 'newer';

/** How far from the bottom still counts as at the bottom: about two lines. */
const PIN_SLACK_PX = 80;

/**
 * Tell what changed in a message list since it was last drawn.
 *
 * @param previous - What it showed before; `null` when it showed no messages.
 * @param next - What it shows now.
 */
export const boardScrollChange = (
  previous: BoardScrollShown | null,
  next: BoardScrollShown
): BoardScrollChange => {
  if (previous === null || previous.topicId !== next.topicId) {
    return 'opened';
  }

  if (previous.firstId !== next.firstId) {
    return 'older';
  }

  return previous.jumpToken === next.jumpToken ? 'newer' : 'jump';
};

/** Whether the list is at its bottom, or close enough that new messages should keep it there. */
export const isBoardScrollPinned = ({
  scrollTop,
  scrollHeight,
  clientHeight,
}: BoardScrollBox): boolean => scrollHeight - scrollTop - clientHeight <= PIN_SLACK_PX;

interface BoardScrollInput extends BoardScrollBox {
  change: BoardScrollChange;
  /** Whether the list was at its bottom before the change. */
  pinned: boolean;
  /** How far down the message that was first has moved: the height of what loaded above it. */
  shift: number;
}

/**
 * Where a message list should scroll to after it changed, or `null` to
 * leave it where it is. A topic opens at its newest message; the reader's
 * own post brings them to it; older messages loading above leave the same
 * message in view; a new message is followed only by a reader who was
 * already at the bottom, never by one who scrolled up to read.
 *
 * @returns The new `scrollTop`, or `null`.
 */
export const boardScrollTarget = ({
  change,
  pinned,
  shift,
  scrollTop,
  scrollHeight,
  clientHeight,
}: BoardScrollInput): number | null => {
  const bottom = Math.max(0, scrollHeight - clientHeight);
  if (change === 'older') {
    return scrollTop + shift;
  }

  return change === 'newer' && !pinned ? null : bottom;
};
