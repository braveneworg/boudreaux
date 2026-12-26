/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useRef } from 'react';
import type { RefObject } from 'react';

import { boardArrivals } from '@/lib/board/board-scroll';
import type { BoardMessageView } from '@/lib/types/domain/board';

import { revealIn } from './board-glide';
import { isListInHand } from './board-list-in-hand';
import { enterFromTheRight } from './board-motion';
import { useBoardArrivals } from './use-board-arrivals';

/** The list a thread's message is in, which is what scrolls. */
const SCROLLER = '[data-board-scroller]';

/**
 * Brings a reply that has just appeared in an open thread in from the right,
 * and scrolls the messages to it. A reader who is writing a reply keeps their place:
 * their own reply lands over the field it was written in, and nobody else's
 * moves the field from under them.
 *
 * @param parentId - The message the thread is under.
 * @param replies - Its replies; `undefined` while they are read.
 * @returns Goes on the thread. Each reply inside carries `data-board-reply`.
 */
export const useBoardReplyArrivals = (
  parentId: string,
  replies: readonly BoardMessageView[] | undefined
): RefObject<HTMLDivElement | null> => {
  const threadRef = useRef<HTMLDivElement>(null);

  useBoardArrivals({
    listKey: parentId,
    rows: replies?.map(({ id }) => id) ?? null,
    arrived: boardArrivals,
    onArrive: (id) => {
      const thread = threadRef.current;
      const row = thread?.querySelector(`[data-board-reply="${CSS.escape(id)}"]`);
      if (!(row instanceof HTMLElement)) {
        return;
      }

      const list = row.closest(SCROLLER);
      // In a thread, that is: the composer is outside the list, which can move behind it.
      const isWriting = list?.querySelector('[contenteditable="true"]:focus') != null;
      if (list instanceof HTMLElement && !isWriting && !isListInHand(list)) {
        // Measured before the row is set off to the side.
        revealIn(list, row);
      }
      enterFromTheRight(row);
    },
  });

  return threadRef;
};
