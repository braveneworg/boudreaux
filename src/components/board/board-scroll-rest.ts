/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** How long nothing has scrolled before a scroll counts as over. */
const REST_MS = 150;

/**
 * Hear when an element that was scrolled has come to rest. Its `scrollend`
 * event would not do: a smooth scroll drawn frame by frame ends one on each.
 *
 * @returns Stops that, a scroll under way included.
 */
export const whenScrollRests = (element: HTMLElement, onRest: () => void): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onScroll = (): void => {
    clearTimeout(timer);
    timer = setTimeout(onRest, REST_MS);
  };
  element.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    clearTimeout(timer);
    element.removeEventListener('scroll', onScroll);
  };
};
