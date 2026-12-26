/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** The lists a reader has hold of now. */
const inHand = new WeakSet<HTMLElement>();

/**
 * Whether the reader has hold of a list: a finger on it, its scrollbar, or
 * text in it being selected. Nothing else may scroll it meanwhile.
 */
export const isListInHand = (list: HTMLElement): boolean => inHand.has(list);

/**
 * Follow when the reader takes hold of a list and lets go of it. A finger
 * is followed by its touches: the browser ends its pointer as soon as it
 * begins to scroll. Only a mouse's main button counts: the menu another one
 * opens can keep its release to itself.
 *
 * @returns Stops that.
 */
export const watchListInHand = (list: HTMLElement): (() => void) => {
  const watching = new AbortController();
  const { signal } = watching;
  const letGo = (): void => {
    inHand.delete(list);
  };
  const onPointerEnd = ({ pointerType }: PointerEvent): void => {
    if (pointerType !== 'touch') {
      letGo();
    }
  };
  // The scrollbar is beside the list, in the box around both.
  const around = list.parentElement ?? list;
  around.addEventListener(
    'pointerdown',
    ({ pointerType, button }) => {
      if (pointerType !== 'touch' && button === 0) {
        inHand.add(list);
      }
    },
    { signal }
  );
  around.addEventListener('touchstart', () => inHand.add(list), { passive: true, signal });
  document.addEventListener('pointerup', onPointerEnd, { signal });
  document.addEventListener('pointercancel', onPointerEnd, { signal });
  document.addEventListener('touchend', letGo, { signal });
  document.addEventListener('touchcancel', letGo, { signal });

  return () => {
    watching.abort();
    letGo();
  };
};
