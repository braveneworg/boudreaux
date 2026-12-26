/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardArrivals,
  boardScrollChange,
  boardScrollTarget,
  isBoardScrollPinned,
} from '@/lib/board/board-scroll';
import type { BoardScrollChange, BoardScrollShown } from '@/lib/board/board-scroll';

import { endGlideIn, glideTo, isGlidingIn } from './board-glide';
import { isListInHand } from './board-list-in-hand';
import {
  boardListLayout,
  boardReadingShift,
  bottomOfList,
  placeInList,
  scrolledBefore,
} from './board-list-layout';

import type { BoardListLayout } from './board-list-layout';

/** Where a reply is written, inside a message. */
const WRITING = '[contenteditable="true"]';

/** What the list showed when it was last placed, and where each message sat. */
interface BoardScrollDrawn {
  shown: BoardScrollShown;
  layout: BoardListLayout;
}

/** The newest of the messages that appeared between two draws. */
const newestArrival = (before: BoardScrollShown | null, next: BoardScrollShown): string | null =>
  boardArrivals(before?.ids ?? [], next.ids).at(-1) ?? null;

/** The changes a reader watches happen. Any other places the list before it is painted. */
const isWatched = (change: BoardScrollChange): boolean => change === 'arrived' || change === 'jump';

/** The messages that arrived, and where to go for them. */
interface BoardScrollStep {
  change: BoardScrollChange;
  /** The new `scrollTop`; `null` to leave the list where it is. */
  target: number | null;
  /** The newest message that arrived; `null` when none did. */
  arrivedId: string | null;
}

/**
 * Where one message list is scrolled to, and why. `useBoardScroll` holds one
 * for as long as its list is on screen and hands it what happens; the rules
 * are `boardScrollTarget`'s. Nothing here draws anything: it moves the
 * element, and says when a reader missed a message.
 */
export class BoardScrollKeeper {
  /** Whether the reader is at the bottom. */
  private pinned = true;
  /** The reader is doing something inside a message, until they next scroll. */
  private busy = false;
  /**
   * Where the list was last seen scrolled to: a scroll event that finds it
   * anywhere else is the reader's own.
   */
  private lastTop = 0;
  private drawn: BoardScrollDrawn | null = null;
  /** This keeper's smooth scroll is on its way to the newest message. */
  private isGliding = false;

  /**
   * @param onMissed - Told of a message that arrived without the list moving
   *   to it, and `null` once the reader has reached the bottom.
   */
  constructor(private readonly onMissed: (messageId: string | null) => void) {}

  /** No topic's messages are read yet: the next ones are a topic opening. */
  forget(): void {
    this.drawn = null;
  }

  /** Scroll the list to where its reader expects after a change, and note what it shows now. */
  place(viewport: HTMLElement, next: BoardScrollShown): void {
    const { change, target, arrivedId } = this.step(viewport, next);
    const layout = boardListLayout(viewport);
    this.keepInView(viewport, next, layout);
    this.drawn = { shown: next, layout };

    if (target === null) {
      if (arrivedId !== null) {
        this.onMissed(arrivedId);
      }
    } else if (isWatched(change)) {
      this.glide(viewport);
    } else {
      this.stop(viewport);
      this.move(viewport, target);
      this.pinned = isBoardScrollPinned(viewport);
    }

    if (change === 'opened') {
      this.onMissed(null);
    }
  }

  /**
   * The list, or something in it, changed size. A reader at the newest
   * message stays there; any other stays on the message they are reading,
   * which what heads the messages may have pushed down.
   */
  resized(viewport: HTMLElement): void {
    if (this.drawn === null) {
      return;
    }

    const { shown, layout: before } = this.drawn;
    const layout = boardListLayout(viewport);
    this.drawn = { shown, layout };
    // A smooth scroll asks where the bottom is on every frame: it takes the growth in.
    if (isGlidingIn(viewport)) {
      return;
    }

    if (!isListInHand(viewport)) {
      const scrollTop = scrolledBefore(viewport, this.lastTop);
      const staysAtBottom = this.pinned && !this.busy && shown.ids.length > 0;
      const shift = boardReadingShift(before, layout, scrollTop) ?? 0;
      if (staysAtBottom || shift !== 0) {
        this.move(viewport, staysAtBottom ? bottomOfList(viewport) : scrollTop + shift);
      }
    }
    // Whether that is still the bottom is asked again.
    this.pinned = isBoardScrollPinned(viewport);
  }

  /**
   * The browser reported a scroll. It reports the keeper's own too, and
   * after the list may have grown under it: only a move is the reader's. Up
   * takes them off the bottom; reaching the bottom puts them back on it.
   */
  scrolled(viewport: HTMLElement): void {
    const moved = viewport.scrollTop - this.lastTop;
    this.lastTop = viewport.scrollTop;
    if (isBoardScrollPinned(viewport)) {
      this.pinned = true;
      this.onMissed(null);
    } else if (moved < 0) {
      this.pinned = false;
    }

    if (moved !== 0) {
      this.busy = false;
    }
  }

  /** The reader clicked or typed in a message: the list must not move under them. */
  interacted(): void {
    this.busy = true;
  }

  /** The reader asked for the newest message. */
  goToNewest(viewport: HTMLElement): void {
    this.busy = false;
    this.onMissed(null);
    this.glide(viewport);
  }

  /** End the smooth scroll on its way, where it is: this keeper's, or one to a reply. */
  stop(viewport: HTMLElement): void {
    endGlideIn(viewport);
  }

  private step(viewport: HTMLElement, next: BoardScrollShown): BoardScrollStep {
    const before = this.drawn?.shown ?? null;
    const change = boardScrollChange(before, next);
    const isOccupied =
      isListInHand(viewport) || viewport.querySelector(`${WRITING}:focus`) !== null;
    const { scrollHeight, clientHeight } = viewport;

    return {
      change,
      target: boardScrollTarget({
        change,
        pinned: this.pinned && !isOccupied,
        busy: this.busy || isOccupied,
        isEmpty: next.ids.length === 0,
        scrollHeight,
        clientHeight,
      }),
      arrivedId: change === 'arrived' ? newestArrival(before, next) : null,
    };
  }

  /**
   * Hold the message being read where the reader sees it when what is above
   * it changed: older ones were loaded, or one has come or gone.
   */
  private keepInView(viewport: HTMLElement, next: BoardScrollShown, layout: BoardListLayout): void {
    if (this.drawn === null) {
      return;
    }

    const { shown, layout: before } = this.drawn;
    const scrollTop = scrolledBefore(viewport, this.lastTop);
    // Older ones load over a reader who may still be above every message: the
    // first of those left is then the one to hold.
    const firstKept = shown.ids.find((id) => layout.tops.has(id)) ?? '';
    const firstTop = shown.ids[0] === next.ids[0] ? 0 : (before.tops.get(firstKept) ?? 0);
    const shift = boardReadingShift(before, layout, Math.max(scrollTop, firstTop)) ?? 0;
    if (shift === 0) {
      return;
    }

    // One on its way would go on from where the list was: it starts again from here.
    const wasGliding = this.isGliding;
    this.stop(viewport);
    this.move(viewport, scrollTop + shift);
    this.pinned = isBoardScrollPinned(viewport);
    if (wasGliding) {
      this.glide(viewport);
    }
  }

  private move(viewport: HTMLElement, scrollTop: number): void {
    viewport.scrollTop = scrollTop;
    this.lastTop = viewport.scrollTop;
  }

  private glide(viewport: HTMLElement): void {
    // One already on its way goes to wherever the newest message is by then.
    if (this.isGliding) {
      return;
    }

    this.isGliding = true;
    glideTo(viewport, {
      target: () => placeInList(viewport, this.drawn?.shown.ids.at(-1)),
      onMove: (scrollTop) => {
        this.lastTop = scrollTop;
      },
      onEnd: () => {
        this.isGliding = false;
        this.pinned = isBoardScrollPinned(viewport);
      },
    });
  }
}
