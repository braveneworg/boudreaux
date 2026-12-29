/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardListBox } from './board-list-in-hand';

/** How far a finger moves, in pixels, before it is dragging and not pressing. */
const DRAG_PX = 10;
/**
 * The keys that move a list when they are pressed on something in it. Tab
 * moves the focus, and the list goes with it.
 */
const MOVES_LIST = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
  'Tab',
]);
/** Where those keys move a caret and scroll nothing. */
const TYPED_IN = 'input, textarea, select, [contenteditable="true"]';
/** What the space bar presses, and scrolls nothing from. */
const PRESSED = 'button, [role="button"], summary';

/** Whether a key pressed on an element moves the list it is in. */
const movesList = (key: string, on: Element): boolean =>
  MOVES_LIST.has(key) &&
  on.closest(TYPED_IN) === null &&
  (key !== ' ' || on.closest(PRESSED) === null);

/** The bar of a list's scrollbar. */
const THUMB = '[data-board-thumb]';

/**
 * Hear the wheel turned up or down over an element, or one finger dragged
 * up or down it. A wheel turned with Control down zooms the page, one turned
 * sideways and two fingers move nothing up or down, and a finger that
 * barely moves is a press: none of those is heard.
 *
 * @param onMove - Told at each turn of the wheel, and at each move of a
 *   finger once it is dragging.
 * @param signal - Ends the hearing.
 */
export const hearWheelOrDrag = (
  element: HTMLElement,
  onMove: () => void,
  signal: AbortSignal
): void => {
  let downAt: number | null = null;
  element.addEventListener(
    'wheel',
    ({ deltaY, ctrlKey }) => {
      if (deltaY !== 0 && !ctrlKey) {
        onMove();
      }
    },
    { passive: true, signal }
  );
  element.addEventListener(
    'touchstart',
    ({ touches }) => {
      downAt = touches.length === 1 ? (touches[0]?.clientY ?? null) : null;
    },
    { passive: true, signal }
  );
  element.addEventListener(
    'touchmove',
    ({ touches }) => {
      const at = touches[0]?.clientY;
      if (downAt !== null && at !== undefined && Math.abs(at - downAt) > DRAG_PX) {
        onMove();
      }
    },
    { passive: true, signal }
  );
};

/**
 * Hear a reader scroll a list themselves: with the wheel, a finger, a key
 * that moves it pressed on something in it, or its scrollbar. A press on
 * the words in a list gives the list the focus (`BoardScrollArea`), so the
 * keys pressed after it are heard here too. It is what
 * they do that is heard, and not the list moving: a scroll the page makes,
 * to a message that arrived or because the list changed size, is not one
 * of theirs. So a turn of the wheel at the end of the list, which moves
 * nothing, is heard too.
 *
 * @returns Stops that.
 */
export const watchReaderScroll = (list: HTMLElement, onScroll: () => void): (() => void) => {
  const hearing = new AbortController();
  const { signal } = hearing;
  hearWheelOrDrag(list, onScroll, signal);
  list.addEventListener(
    'keydown',
    ({ key, target }) => {
      if (target instanceof Element && movesList(key, target)) {
        onScroll();
      }
    },
    { signal }
  );
  boardListBox(list).addEventListener(
    'pointerdown',
    ({ target }) => {
      if (target instanceof Element && target.closest(THUMB) !== null) {
        onScroll();
      }
    },
    { signal }
  );

  return () => hearing.abort();
};
