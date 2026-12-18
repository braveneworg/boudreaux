/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

import {
  boardScrollChange,
  boardScrollTarget,
  isBoardScrollPinned,
} from '@/lib/board/board-scroll';
import type { BoardScrollShown } from '@/lib/board/board-scroll';

/** Marks what the list holds: what heads the messages, and the messages. Its size is watched. */
const WATCHED = '[data-board-scroll-watch]';

/** What the scrolling element of a message list is given. */
export interface BoardScrollControls {
  /**
   * Goes on the element that scrolls. Each message row inside carries
   * `data-board-message`; what heads the messages, and the list of them,
   * carry `data-board-scroll-watch`.
   */
  viewportRef: RefObject<HTMLDivElement | null>;
  /** Goes on that element's `onScroll`: it notes whether the reader is at the bottom. */
  onScroll: () => void;
  /**
   * Goes on the messages, for a click or a key press inside one: the reader
   * is doing something there, and the list must not move under them.
   */
  onInteract: () => void;
}

/** How far down the list a message's row sits, or `null` when it is not drawn. */
const rowTop = (viewport: HTMLElement, messageId: string): number | null => {
  const row = viewport.querySelector(`[data-board-message="${CSS.escape(messageId)}"]`);

  return row === null
    ? null
    : row.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
};

/** What the list showed when it was last placed, and where its first message sat. */
interface BoardScrollDrawn {
  shown: BoardScrollShown;
  firstTop: number;
}

/**
 * Scroll the list to where its reader expects after a change, and answer
 * what it shows now, for the next change to be told from.
 */
const place = (
  viewport: HTMLElement,
  previous: BoardScrollDrawn | null,
  next: BoardScrollShown,
  pinned: boolean
): BoardScrollDrawn => {
  // How far the message that was first has moved down: what loaded above it.
  const movedTo = previous === null ? null : rowTop(viewport, previous.shown.firstId);
  const target = boardScrollTarget({
    change: boardScrollChange(previous?.shown ?? null, next),
    pinned,
    shift: previous === null || movedTo === null ? 0 : movedTo - previous.firstTop,
    scrollTop: viewport.scrollTop,
    scrollHeight: viewport.scrollHeight,
    clientHeight: viewport.clientHeight,
  });
  if (target !== null) {
    viewport.scrollTop = target;
  }

  return { shown: next, firstTop: rowTop(viewport, next.firstId) ?? 0 };
};

/**
 * Keeps a message list scrolled where its reader expects after each change:
 * at the newest message when a topic opens, on the same message when older
 * ones load above it, following new messages only from the bottom, and at
 * the reader's own post once they send one. The rules are
 * `boardScrollTarget`'s; this measures the list and applies them before
 * the browser paints, so nothing is seen to jump.
 *
 * A reader at the bottom also stays there when the list or anything in it
 * changes size on its own: the window is resized, text wraps again once a
 * font loads. What grows because of something the reader did inside a
 * message does not move them: a thread they opened stays where they opened
 * it, and if it took them off the bottom, new messages are no longer
 * followed until they scroll back.
 *
 * @param shown - The topic, its oldest message on screen and the count of
 *   the reader's own posts; `null` while there are no messages to show.
 * @param lastId - The newest message on screen: a new one runs the rules again.
 */
export const useBoardScroll = (
  shown: BoardScrollShown | null,
  lastId: string | null
): BoardScrollControls => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  // The reader is doing something inside a message, until they next scroll.
  const busy = useRef(false);
  // Where the list was last seen scrolled to: a scroll event that finds it
  // anywhere else is the reader's own.
  const lastTop = useRef(0);
  const drawn = useRef<BoardScrollDrawn | null>(null);
  const topicId = shown?.topicId ?? null;
  const firstId = shown?.firstId ?? null;
  const jumpToken = shown?.jumpToken ?? 0;
  const hasMessages = firstId !== null;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null || topicId === null || firstId === null) {
      drawn.current = null;
      return;
    }

    drawn.current = place(viewport, drawn.current, { topicId, firstId, jumpToken }, pinned.current);
    pinned.current = isBoardScrollPinned(viewport);
    lastTop.current = viewport.scrollTop;
  }, [topicId, firstId, lastId, jumpToken]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null) {
      return;
    }

    const observer = new ResizeObserver(() => {
      if (pinned.current && !busy.current) {
        viewport.scrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        lastTop.current = viewport.scrollTop;
      } else {
        // Left where they are: whether that is still the bottom is asked again.
        pinned.current = isBoardScrollPinned(viewport);
      }
    });
    observer.observe(viewport);
    viewport.querySelectorAll(WATCHED).forEach((watched) => {
      observer.observe(watched);
    });

    return () => {
      observer.disconnect();
    };
    // Run again once there are messages: their list is watched too.
  }, [topicId, hasMessages]);

  return {
    viewportRef,
    onScroll: () => {
      const viewport = viewportRef.current;
      if (viewport === null) {
        return;
      }

      // A browser reports the hook's own scroll too, and after the list may
      // have grown under it: only a move is the reader's. Up takes them off
      // the bottom; reaching the bottom puts them back on it.
      const top = viewport.scrollTop;
      const moved = top - lastTop.current;
      lastTop.current = top;
      if (isBoardScrollPinned(viewport)) {
        pinned.current = true;
      } else if (moved < 0) {
        pinned.current = false;
      }
      if (moved !== 0) {
        busy.current = false;
      }
    },
    onInteract: () => {
      busy.current = true;
    },
  };
};
