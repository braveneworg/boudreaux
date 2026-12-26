/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { cubicBezier } from 'motion';

import { prefersLessMotion } from './board-motion';

/** Gathers way and brakes gently, so the eye can follow the messages as they pass. */
const GLIDE_EASE = cubicBezier(0.45, 0.05, 0.2, 1);
const SHORTEST_MS = 320;
const LONGEST_MS = 760;
/** What each pixel to cover adds. */
const MS_PER_PX = 0.45;

/** What a reader does to scroll for themselves. Any of it ends a glide. */
const TAKES_OVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** The room left between a revealed row and the edge of its list. */
const REVEAL_MARGIN_PX = 16;
/** Marks what heads a list and may stay over it as it scrolls. */
const HEADS = '[data-board-heads]';

interface GlideOptions {
  /**
   * Where to go, asked before each frame: the list may grow while it is on
   * its way, as a picture in it loads or a message in it slides in.
   */
  target: () => number;
  /** Told of every place the glide puts the list, before the browser reports the scroll. */
  onMove: (scrollTop: number) => void;
  /** Told once the glide has ended, by arriving or by the reader taking over. */
  onEnd: () => void;
}

/** The glide under way in each element, by what ends it. */
const underWay = new WeakMap<HTMLElement, () => void>();

/** End the glide under way in an element, where it is, whoever started it. */
export const endGlideIn = (element: HTMLElement): void => {
  underWay.get(element)?.();
};

/** Whether an element is being scrolled smoothly now, whoever started it. */
export const isGlidingIn = (element: HTMLElement): boolean => underWay.has(element);

/**
 * Scroll an element to a place smoothly, on the browser's own frames. One
 * already under way in it ends: an element goes to one place at a time. The
 * reader keeps the last word: a turn of the wheel, a touch or a key ends it
 * where it is.
 *
 * It goes there at once for a reader who asked for less motion, and in a
 * tab nobody is looking at, whose browser draws no frames.
 *
 * @returns Ends the glide where it is. Safe to call once it has ended.
 */
export const glideTo = (
  element: HTMLElement,
  { target, onMove, onEnd }: GlideOptions
): (() => void) => {
  endGlideIn(element);

  const go = (scrollTop: number): void => {
    element.scrollTop = scrollTop;
    onMove(element.scrollTop);
  };

  if (prefersLessMotion() || document.hidden) {
    go(target());
    onEnd();
    return () => {};
  }

  const from = element.scrollTop;
  const duration = Math.min(LONGEST_MS, SHORTEST_MS + Math.abs(target() - from) * MS_PER_PX);
  const startedAt = performance.now();
  const reader = new AbortController();
  let frame = 0;

  const end = (): void => {
    if (reader.signal.aborted) {
      return;
    }

    cancelAnimationFrame(frame);
    reader.abort();
    underWay.delete(element);
    onEnd();
  };

  const step = (): void => {
    const done = Math.min(1, (performance.now() - startedAt) / duration);
    go(from + (target() - from) * GLIDE_EASE(done));
    if (done === 1) {
      end();
    } else {
      frame = requestAnimationFrame(step);
    }
  };

  // The scrollbar is beside the element, in the box around both.
  const heardOn = element.parentElement ?? element;
  TAKES_OVER.forEach((event) => {
    heardOn.addEventListener(event, end, { passive: true, signal: reader.signal });
  });
  frame = requestAnimationFrame(step);
  underWay.set(element, end);

  return end;
};

/** How much of the top of a list is under what stays over it. */
export const coveredAtTop = (list: HTMLElement): number =>
  [...list.querySelectorAll(HEADS)]
    .filter((head) => getComputedStyle(head).position === 'sticky')
    .reduce((covered, head) => covered + head.getBoundingClientRect().height, 0);

/**
 * Scroll a list smoothly, no further than it takes for a row to be seen
 * whole. A row already in view moves nothing.
 *
 * @param list - The element that scrolls.
 * @param row - A row anywhere inside it.
 */
export const revealIn = (list: HTMLElement, row: HTMLElement): void => {
  const view = list.getBoundingClientRect();
  const { top, bottom } = row.getBoundingClientRect();
  const above = top - REVEAL_MARGIN_PX - (view.top + coveredAtTop(list));
  const below = bottom + REVEAL_MARGIN_PX - view.bottom;
  // A row taller than the list is shown from its top.
  const by = above < 0 ? above : Math.min(above, Math.max(0, below));
  if (by === 0) {
    return;
  }

  const to = list.scrollTop + by;
  glideTo(list, { target: () => to, onMove: () => {}, onEnd: () => {} });
};
