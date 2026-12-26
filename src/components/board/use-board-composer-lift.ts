/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, PointerEvent, RefObject, SyntheticEvent } from 'react';

import { BoardComposerLifter } from './board-composer-lifter';

import type { BoardComposerField } from './board-composer';
import type { BoardComposerFloat } from './board-composer-float';

export interface BoardComposerLift {
  isLifted: boolean;
  /** Goes on what holds the composer's place on the bar. */
  slotRef: RefObject<HTMLDivElement | null>;
  /** Goes on the composer's own box. */
  boxRef: RefObject<HTMLDivElement | null>;
  /** The box once it is lifted, for its handle. */
  float: () => BoardComposerFloat | null;
  /** Put it back on the bar. */
  putBack: () => void;
  /** Go on the composer's box. */
  handlers: {
    onFocus: (event: FocusEvent) => void;
    onBlur: (event: FocusEvent) => void;
    onPointerDown: (event: PointerEvent) => void;
    onInput: (event: SyntheticEvent) => void;
    onKeyDown: (event: KeyboardEvent) => void;
  };
}

/**
 * Hear only what happens in the composer itself. React also tells it of
 * what happens in a dialog or a menu it opened, which is elsewhere on the
 * page: Escape there is its own, and what is typed there is no message.
 */
const whenInside =
  <Happening extends SyntheticEvent>(listener: (event: Happening) => void) =>
  (event: Happening): void => {
    if (event.target instanceof Node && event.currentTarget.contains(event.target)) {
      listener(event);
    }
  };

/**
 * Lifts the composer off its bar and over the messages while something is
 * written in it, and puts it back. `BoardComposerLifter` says when, and
 * `BoardComposerFloat` moves it; this tells the first what the reader does
 * and what became of a send.
 *
 * @param field - The composer's field for the open topic.
 */
export const useBoardComposerLift = ({
  written,
  sending,
  refusal,
}: BoardComposerField): BoardComposerLift => {
  const slotRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [isLifted, setIsLifted] = useState(false);
  const [lifter] = useState(() => new BoardComposerLifter(setIsLifted));

  useLayoutEffect(() => {
    lifter.attach(boxRef.current, slotRef.current);

    return () => lifter.float?.end();
  }, [lifter]);
  useLayoutEffect(() => {
    lifter.drawn();
  }, [lifter, isLifted]);

  const onElsewhere = useEffectEvent(({ target }: Event) =>
    lifter.pressedElsewhere(target, written() === '')
  );
  useEffect(() => {
    if (!isLifted) {
      return;
    }

    const listener = (event: Event): void => onElsewhere(event);
    const stopFollowing = lifter.follow();
    document.addEventListener('pointerdown', listener);
    document.addEventListener('focusin', listener);

    return () => {
      stopFollowing();
      document.removeEventListener('pointerdown', listener);
      document.removeEventListener('focusin', listener);
    };
  }, [lifter, isLifted]);

  // A press that began in the field may end anywhere.
  useEffect(() => {
    const onRelease = (): void => lifter.released();
    document.addEventListener('pointerup', onRelease);
    document.addEventListener('pointercancel', onRelease);

    return () => {
      document.removeEventListener('pointerup', onRelease);
      document.removeEventListener('pointercancel', onRelease);
    };
  }, [lifter]);

  const wasSending = useRef(sending);
  useEffect(() => {
    if (wasSending.current && !sending && refusal === null) {
      lifter.posted();
    }
    wasSending.current = sending;
  }, [lifter, sending, refusal]);

  return {
    isLifted,
    slotRef,
    boxRef,
    float: () => lifter.float,
    putBack: () => lifter.putBack(),
    handlers: {
      onFocus: ({ target }) => lifter.focused(target),
      onBlur: ({ currentTarget, relatedTarget }) => {
        if (!(relatedTarget instanceof Node && currentTarget.contains(relatedTarget))) {
          lifter.left(sending);
        }
      },
      onPointerDown: ({ target }) => lifter.pressed(target),
      onInput: whenInside(() => lifter.typed()),
      onKeyDown: whenInside((event) => {
        // Not asked whether it was handled: the editor marks every Escape as its own.
        if (event.key === 'Escape' && isLifted) {
          event.preventDefault();
          lifter.putBack();
        }
      }),
    },
  };
};
