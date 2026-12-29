/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';

export interface BoardModeratorMenuState {
  /** The id of the box of rows, which the button names as what it opens. */
  id: string;
  isOpen: boolean;
  /** The button that opens the menu and shuts it. */
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** The box the menu's rows are in. */
  boxRef: RefObject<HTMLElement | null>;
  /** Open the menu when it is shut, and shut it when it is open. */
  toggle: () => void;
  /** Shut the menu: a row calls it once the reader has chosen it. */
  close: () => void;
}

/**
 * A moderator's menu, open or shut. It is shut until its button is pressed.
 * It shuts at the next press, when a row is chosen, and once the reader
 * turns away from it: a press outside its button and its rows, the focus
 * moving out of both, or Escape. A menu left open would cover what the
 * reader went on to.
 *
 * Shutting takes the rows away. When one of them has the focus, the focus
 * goes to the button first, or it would be lost with the row. A focus that
 * is anywhere else stays where it is.
 */
export const useBoardModeratorMenu = (): BoardModeratorMenuState => {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const close = (): void => {
    if (boxRef.current?.contains(document.activeElement) === true) {
      buttonRef.current?.focus();
    }
    setIsOpen(false);
  };
  const dismiss = useEffectEvent(close);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const listening = new AbortController();
    const { signal } = listening;
    const dismissWhenOutside = ({ target }: Event): void => {
      const isOutside =
        target instanceof Node &&
        [buttonRef, boxRef].every((part) => part.current?.contains(target) !== true);
      if (isOutside) {
        dismiss();
      }
    };

    document.addEventListener('pointerdown', dismissWhenOutside, { signal });
    document.addEventListener('focusin', dismissWhenOutside, { signal });
    document.addEventListener(
      'keydown',
      ({ key }) => {
        if (key === 'Escape') {
          dismiss();
        }
      },
      { signal }
    );

    return () => listening.abort();
  }, [isOpen]);

  return {
    id,
    isOpen,
    buttonRef,
    boxRef,
    toggle: () => (isOpen ? close() : setIsOpen(true)),
    close,
  };
};
