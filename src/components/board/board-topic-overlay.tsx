/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import type { ReactNode, Ref } from 'react';

import { ChevronDown, X } from 'lucide-react';

import { cn } from '@/lib/utils';

import { fadeInQuickly, fadeOutQuickly } from './board-motion';
import { hearWheelOrDrag } from './board-reader-scroll';

const SMALL_BUTTON_CLASS =
  'hover:bg-menu-item-yellow-100 flex items-center gap-1 border-2 border-black bg-zinc-50 text-[13px] font-bold text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-black';

interface BoardShowTopicButtonProps {
  ref?: Ref<HTMLButtonElement>;
  onPress: () => void;
  /** How far under the top of the list the button is, and how tall. */
  className?: string;
  /**
   * Moves the point in the list the button is placed from. It comes after
   * what stays at the top of the list, and with nothing drawn between the
   * two it would start under that.
   */
  anchorClassName?: string;
}

/**
 * Goes after an open topic in the list its messages scroll in, and stays at
 * the top right of the list while the topic is out of sight: it brings the
 * topic back over the messages. It has no height of its own in the list, so
 * it takes no room from them.
 */
export const BoardShowTopicButton = ({
  ref,
  onPress,
  className,
  anchorClassName,
}: BoardShowTopicButtonProps) => (
  <div className={cn('pointer-events-none sticky top-0 z-20 h-0', anchorClassName)}>
    <button
      ref={ref}
      type="button"
      onClick={onPress}
      className={cn(
        SMALL_BUTTON_CLASS,
        'shadow-zine-ink pointer-events-auto absolute top-2 right-4 h-8 px-2.5',
        className
      )}
    >
      <ChevronDown aria-hidden="true" className="size-4" strokeWidth={2.5} />
      Show topic
    </button>
  </div>
);

/** What a caller can do to a topic that is shown over its messages. */
export interface BoardTopicOverlayHandle {
  /** Fade it out, and tell `onHidden` once it has gone. */
  hide: () => void;
  /** Whether the focus is in it: a caller that takes it away says where the focus goes. */
  hasFocus: () => boolean;
}

interface BoardTopicOverlayProps {
  ref?: Ref<BoardTopicOverlayHandle>;
  /**
   * Whether it takes the focus as it shows, so a keyboard and a screen
   * reader are in it: for a reader who asked for it, and not when it shows
   * by itself. Read once, as it shows.
   */
  takesFocus: boolean;
  /**
   * Told once the topic has faded out, to take it away, and whether the
   * focus was in it when it began to. One that was taken away while it
   * faded tells nothing.
   */
  onHidden: (hadFocus: boolean) => void;
  /** Its accent, and where it starts when something stays at the top of the list. */
  className?: string;
  /** The topic: its header and what it is for. */
  children: ReactNode;
}

/**
 * An open topic, shown over its messages. The list does not scroll to it:
 * it fades in quickly at the top of the list, where it lies over the
 * messages, and fades out at Hide topic, at its foot, at Escape, or when
 * its caller hides it, and they are behind it as they were. It is no taller
 * than the list, and a topic with more to it scrolls inside.
 *
 * The messages under it cannot be scrolled through it. So the wheel, or a
 * finger dragged over it, hides it when all of it fits; one with more to
 * scroll to scrolls.
 */
export const BoardTopicOverlay = ({
  ref,
  takesFocus,
  onHidden,
  className,
  children,
}: BoardTopicOverlayProps) => {
  const box = useRef<HTMLDivElement | null>(null);
  const inside = useRef<HTMLDivElement | null>(null);
  const isHiding = useRef(false);
  const focusAsItShows = useRef(takesFocus);
  // The latest one, so a caller's new function does not show the topic all over again.
  const latestOnHidden = useRef(onHidden);
  useEffect(() => {
    latestOnHidden.current = onHidden;
  }, [onHidden]);

  const hide = useCallback((): void => {
    const shown = box.current;
    if (isHiding.current || shown === null) {
      return;
    }
    isHiding.current = true;
    const hadFocus = shown.contains(document.activeElement);
    void fadeOutQuickly(shown).then(() => {
      if (box.current !== null) {
        latestOnHidden.current(hadFocus);
      }
    });
  }, []);
  useImperativeHandle(
    ref,
    () => ({ hide, hasFocus: () => box.current?.contains(document.activeElement) ?? false }),
    [hide]
  );

  // The same function at every render: React runs a new one again, and the
  // topic would fade in and take the focus each time its caller rendered.
  const enter = useCallback(
    (shown: HTMLDivElement) => {
      box.current = shown;
      fadeInQuickly(shown);
      if (focusAsItShows.current) {
        shown.focus({ preventScroll: true });
      }

      const listening = new AbortController();
      const { signal } = listening;
      // Heard on the box and not on the page: Escape pressed in a question
      // the topic asked, which is drawn outside the box, is that question's.
      shown.addEventListener(
        'keydown',
        ({ key }) => {
          if (key === 'Escape') {
            hide();
          }
        },
        { signal }
      );
      hearWheelOrDrag(
        shown,
        () => {
          const within = inside.current;
          if (within !== null && within.scrollHeight <= within.clientHeight) {
            hide();
          }
        },
        signal
      );

      return () => {
        listening.abort();
        box.current = null;
      };
    },
    [hide]
  );

  return (
    <div
      ref={enter}
      role="dialog"
      aria-label="Topic"
      tabIndex={-1}
      className={cn(
        'absolute inset-x-0 top-0 z-20 flex max-h-full flex-col border-b-2 border-black bg-zinc-50 shadow-[0_5px_0_0_var(--card-accent)] outline-none',
        className
      )}
    >
      <div ref={inside} className="min-h-0 overflow-y-auto">
        {children}
      </div>
      <div className="flex justify-end px-5 py-1.5">
        <button type="button" onClick={hide} className={cn(SMALL_BUTTON_CLASS, 'h-7 px-2')}>
          <X aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
          Hide topic
        </button>
      </div>
    </div>
  );
};
