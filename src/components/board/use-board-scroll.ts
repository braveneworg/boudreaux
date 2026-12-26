/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

import type { BoardScrollShown } from '@/lib/board/board-scroll';

import { watchListInHand } from './board-list-in-hand';
import { BoardScrollKeeper } from './board-scroll-keeper';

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
   * Goes on what the list holds, for a click or a key press inside it: the
   * reader is doing something there, and the list must not move under them.
   */
  onInteract: () => void;
  /**
   * The newest message that arrived without the list moving to it, since its
   * reader was doing something above it; `null` once they have reached the
   * bottom.
   */
  missedId: string | null;
  /** Take the reader to the newest message. */
  goToNewest: () => void;
}

/**
 * Keeps a message list scrolled where its reader expects after each change:
 * at the newest message when a topic opens, on the same message when older
 * ones load above it, and at a new message when one arrives or the reader
 * sends one. The rules are `boardScrollTarget`'s; `BoardScrollKeeper`
 * measures the list and applies them. A new message is scrolled to smoothly,
 * so the reader sees the others go by. The rest is done before the browser
 * paints, so nothing is seen to jump. A topic with no messages opens at its
 * top.
 *
 * A reader at the bottom also stays there when the list or anything in it
 * changes size on its own: the window is resized, text wraps again once a
 * font loads. One reading further up stays on their message, whatever grows
 * above it. What grows because of something the reader did inside a message
 * does not move them: a thread they opened stays where they opened it. If it
 * took them off the bottom, or they are writing a reply, a new message does
 * not move them either, until they scroll; it is reported as missed instead.
 *
 * @param shown - The topic, its messages on screen and the count of the
 *   reader's own posts; `null` until its messages are read.
 */
export const useBoardScroll = (shown: BoardScrollShown | null): BoardScrollControls => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [missedId, setMissedId] = useState<string | null>(null);
  const [keeper] = useState(() => new BoardScrollKeeper(setMissedId));
  const topicId = shown?.topicId ?? null;
  const hasMessages = shown !== null && shown.ids.length > 0;

  /** Do something with the list, when it is on screen. */
  const withList = (work: (viewport: HTMLElement) => void): void => {
    if (viewportRef.current !== null) {
      work(viewportRef.current);
    }
  };

  const place = useEffectEvent((): void => {
    if (viewportRef.current === null || shown === null) {
      keeper.forget();
    } else {
      keeper.place(viewportRef.current, shown);
    }
  });
  // One value for what the list shows, so it is placed again only when that changes.
  const shownKey = shown && [shown.topicId, shown.jumpToken, ...shown.ids].join(' ');
  useLayoutEffect(() => {
    place();
  }, [shownKey]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport === null) {
      return;
    }

    const observer = new ResizeObserver(() => {
      keeper.resized(viewport);
    });
    observer.observe(viewport);
    viewport.querySelectorAll(WATCHED).forEach((watched) => {
      observer.observe(watched);
    });

    return () => observer.disconnect();
    // Run again once there are messages: their list is watched too.
  }, [keeper, topicId, hasMessages]);

  // On its own: a topic's first message is scrolled to as it comes, and the
  // change of what is watched must not end that.
  useEffect(() => {
    const viewport = viewportRef.current;

    return () => {
      if (viewport !== null) {
        keeper.stop(viewport);
      }
    };
  }, [keeper, topicId]);

  useEffect(
    () => (viewportRef.current === null ? undefined : watchListInHand(viewportRef.current)),
    []
  );

  return {
    viewportRef,
    missedId,
    onScroll: () => withList((viewport) => keeper.scrolled(viewport)),
    onInteract: () => keeper.interacted(),
    goToNewest: () => withList((viewport) => keeper.goToNewest(viewport)),
  };
};
