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

import { coveredAtTop, glideTo } from './board-glide';

/** Where a reply is written, inside a message. */
const WRITING = '[contenteditable="true"]';

/** How far down the list a message's row sits, or `null` when it is not drawn. */
const rowTop = (viewport: HTMLElement, messageId: string | undefined): number | null => {
  if (messageId === undefined) {
    return null;
  }

  const row = viewport.querySelector(`[data-board-message="${CSS.escape(messageId)}"]`);

  return row === null
    ? null
    : row.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
};

const bottomOf = ({ scrollHeight, clientHeight }: HTMLElement): number =>
  Math.max(0, scrollHeight - clientHeight);

/** What the list showed when it was last placed, and where its first message sat. */
interface BoardScrollDrawn {
  shown: BoardScrollShown;
  firstTop: number;
}

/** The room left over a message that is shown from its top. */
const ABOVE_PX = 12;

/**
 * Where to go for a message: the bottom of the list, or the message's top
 * when it is longer than the list shows at once, so it is read from its start.
 */
const placeOf = (viewport: HTMLElement, messageId: string | undefined): number => {
  const bottom = bottomOf(viewport);
  const top = rowTop(viewport, messageId);

  return top === null ? bottom : Math.min(bottom, top - coveredAtTop(viewport) - ABOVE_PX);
};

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
  /** Ends the smooth scroll on its way; `null` when none is. */
  private endGlide: (() => void) | null = null;

  /**
   * @param onMissed - Told of a message that arrived without the list moving
   *   to it, and `null` once the reader has reached the bottom.
   */
  constructor(private readonly onMissed: (messageId: string | null) => void) {}

  /** Nothing is shown: the next messages are a topic opening. */
  forget(): void {
    this.drawn = null;
  }

  /** Scroll the list to where its reader expects after a change, and note what it shows now. */
  place(viewport: HTMLElement, next: BoardScrollShown): void {
    const { change, target, arrivedId } = this.step(viewport, next);
    this.drawn = { shown: next, firstTop: rowTop(viewport, next.ids[0]) ?? 0 };

    if (target === null) {
      if (arrivedId !== null) {
        this.onMissed(arrivedId);
      }
    } else if (isWatched(change)) {
      this.glide(viewport);
    } else {
      this.stop();
      this.move(viewport, target);
      this.pinned = isBoardScrollPinned(viewport);
    }

    if (change === 'opened') {
      this.onMissed(null);
    }
  }

  /** The list, or something in it, changed size. */
  resized(viewport: HTMLElement): void {
    // A smooth scroll asks where the bottom is on every frame: it takes the growth in.
    if (this.endGlide !== null) {
      return;
    }

    if (this.pinned && !this.busy) {
      this.move(viewport, bottomOf(viewport));
    } else {
      // Left where they are: whether that is still the bottom is asked again.
      this.pinned = isBoardScrollPinned(viewport);
    }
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

  /** End the smooth scroll on its way, where it is. */
  stop(): void {
    this.endGlide?.();
  }

  private step(viewport: HTMLElement, next: BoardScrollShown): BoardScrollStep {
    const before = this.drawn?.shown ?? null;
    const change = boardScrollChange(before, next);
    const isWriting = viewport.querySelector(`${WRITING}:focus`) !== null;
    const { scrollTop, scrollHeight, clientHeight } = viewport;

    return {
      change,
      target: boardScrollTarget({
        change,
        pinned: this.pinned && !isWriting,
        busy: this.busy || isWriting,
        shift: this.shiftIn(viewport),
        scrollTop,
        scrollHeight,
        clientHeight,
      }),
      arrivedId: change === 'arrived' ? newestArrival(before, next) : null,
    };
  }

  /** How far the message that was first has moved down: what loaded above it. */
  private shiftIn(viewport: HTMLElement): number {
    if (this.drawn === null) {
      return 0;
    }

    const { shown, firstTop } = this.drawn;

    return (rowTop(viewport, shown.ids[0]) ?? firstTop) - firstTop;
  }

  private move(viewport: HTMLElement, scrollTop: number): void {
    viewport.scrollTop = scrollTop;
    this.lastTop = viewport.scrollTop;
  }

  private glide(viewport: HTMLElement): void {
    // One already on its way goes to wherever the newest message is by then.
    if (this.endGlide !== null) {
      return;
    }

    let ended = false;
    const end = glideTo(viewport, {
      target: () => placeOf(viewport, this.drawn?.shown.ids.at(-1)),
      onMove: (scrollTop) => {
        this.lastTop = scrollTop;
      },
      onEnd: () => {
        ended = true;
        this.endGlide = null;
        this.pinned = isBoardScrollPinned(viewport);
      },
    });
    // It ends at once for a reader who asked for less motion.
    this.endGlide = ended ? null : end;
  }
}
