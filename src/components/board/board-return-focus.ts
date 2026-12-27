/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What focus can go back to once a question about a control has closed. */
interface FocusPlaces {
  /** The control that asked, or `null` once it has left the page. */
  control: HTMLElement | null;
  /** The board's panel it was in, or `null` when that may leave the screen as well. */
  panel: HTMLElement | null;
}

/**
 * Focus something that is not focusable by itself, for as long as it has the
 * focus. Left focusable, it would take the focus at every click in it, and
 * the arrow keys would then no longer scroll the list it holds.
 */
const focusForNow = (place: HTMLElement): void => {
  place.tabIndex = -1;
  place.addEventListener('blur', () => place.removeAttribute('tabindex'), { once: true });
  place.focus({ preventScroll: true });
};

/**
 * Give focus back to the control that asked. When what was asked about took
 * the control with it, focus goes to the panel it was in, or to the board.
 */
export const returnBoardFocus = ({ control, panel }: FocusPlaces): void => {
  if (control !== null) {
    control.focus();
    return;
  }

  const place = panel ?? document.querySelector<HTMLElement>('[data-board]');
  if (place !== null) {
    focusForNow(place);
  }
};
