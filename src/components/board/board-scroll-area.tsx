/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode, RefObject } from 'react';

import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';

import { cn } from '@/lib/utils';

interface BoardScrollAreaProps {
  /** Goes on the element that scrolls. */
  viewportRef?: RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  /** Classes of the element that scrolls. */
  viewportClassName?: string;
  /**
   * What floats over the list and does not scroll with it, and is before it
   * in the page: a keyboard and a screen reader meet it before the list.
   */
  before?: ReactNode;
  /** What floats over the list and does not scroll with it, met after the list. */
  over?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * The scrollbar, after the one iOS draws: a thin rounded bar over the
 * content, with no track, that shows while the list moves and then fades. It
 * takes no width from the list, and nothing is drawn when everything fits.
 *
 * The strip it runs in lets every press through to the messages. Only the
 * bar itself takes one. A finger takes hold of it 40px wide and no less than
 * 40px tall. A mouse needs less, and is given the empty margin beside the
 * messages alone: any wider and the bar would take the presses meant for the
 * buttons at their right end. It thickens while it is held.
 *
 * The thumb's width is marked important because Radix writes one inline, from
 * a variable it sets for a horizontal bar only: a vertical thumb is 0px wide.
 */
const ScrollIndicator = () => (
  <ScrollAreaPrimitive.Scrollbar
    orientation="vertical"
    className="data-[state=hidden]:motion-safe:animate-out data-[state=hidden]:fade-out-0 data-[state=visible]:motion-safe:animate-in data-[state=visible]:fade-in-0 pointer-events-none z-20 flex w-2 touch-none py-1.5 pr-0.75 duration-300 select-none"
  >
    <ScrollAreaPrimitive.Thumb
      data-board-thumb=""
      className="group pointer-events-auto relative !w-full before:absolute before:top-1/2 before:-right-0.75 before:h-full before:min-h-10 before:w-5 before:-translate-y-1/2 before:content-[''] pointer-coarse:before:w-10"
    >
      <span className="absolute inset-y-0 right-0 w-0.75 rounded-full bg-black/45 transition-[width,background-color] duration-150 group-hover:w-1.5 group-hover:bg-black/60 group-active:w-1.5 group-active:bg-black/70 motion-reduce:transition-none" />
    </ScrollAreaPrimitive.Thumb>
  </ScrollAreaPrimitive.Scrollbar>
);

/**
 * A list on the board that scrolls on its own, under a scrollbar that keeps
 * out of the way. It scrolls as any element does: the wheel, a finger and
 * the keyboard are the browser's.
 *
 * A press on the words in it gives the list the focus, with no place in
 * the Tab order: the keys that scroll it after that are pressed on it, and
 * not on the page, so what listens on the list hears them.
 */
export const BoardScrollArea = ({
  viewportRef,
  onScroll,
  viewportClassName,
  before,
  over,
  className,
  children,
}: BoardScrollAreaProps) => (
  <ScrollAreaPrimitive.Root
    type="scroll"
    scrollHideDelay={900}
    className={cn('relative flex min-h-0 flex-1 flex-col', className)}
  >
    {before}
    {/* Radix lays the content out as a table, which grows as wide as its longest
        word and lets it run out of the panel: it is a block here. */}
    <ScrollAreaPrimitive.Viewport
      ref={viewportRef}
      onScroll={onScroll}
      data-board-scroller=""
      tabIndex={-1}
      className={cn('min-h-0 flex-1 outline-none [&>div]:!block', viewportClassName)}
    >
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollIndicator />
    {over}
  </ScrollAreaPrimitive.Root>
);
