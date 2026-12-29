/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode, Ref } from 'react';

import { ChevronDown, X } from 'lucide-react';

import { cn } from '@/lib/utils';

import { fadeInQuickly, fadeOutQuickly } from './board-motion';

const SMALL_BUTTON_CLASS =
  'hover:bg-menu-item-yellow-100 flex items-center gap-1 border-2 border-black bg-zinc-50 text-[13px] font-bold text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-black';

interface BoardShowTopicButtonProps {
  ref?: Ref<HTMLButtonElement>;
  onPress: () => void;
  /** How far under the top of the list the button is, and how tall. */
  className?: string;
}

/**
 * Goes after an open topic in the list its messages scroll in, and stays at
 * the top right of the list once the topic has scrolled away with them: it
 * brings the topic back over them. It has no height of its own in the list,
 * so it takes no room from the messages.
 */
export const BoardShowTopicButton = ({ ref, onPress, className }: BoardShowTopicButtonProps) => (
  <div className="pointer-events-none sticky top-0 z-20 h-0">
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

interface BoardTopicOverlayProps {
  /** Told once the topic has faded out, to take it away. */
  onClose: () => void;
  /** Its accent, and where it starts when something stays at the top of the list. */
  className?: string;
  /** The topic: its header and what it is for. */
  children: ReactNode;
}

/**
 * An open topic, shown over its messages when asked for. The list does not
 * scroll to it: it fades in quickly at the top of the list, where it lies
 * over the messages, and fades out at Close topic, at its foot, or at
 * Escape, and they are behind it as they were. It is no taller than the
 * list, and a topic with more to it scrolls inside.
 *
 * It takes the focus as it shows, so a keyboard and a screen reader are in
 * it.
 */
export const BoardTopicOverlay = ({ onClose, className, children }: BoardTopicOverlayProps) => {
  const box = useRef<HTMLDivElement | null>(null);
  const isClosing = useRef(false);
  // The latest one, so a caller's new function does not show the topic all over again.
  const latestOnClose = useRef(onClose);
  useEffect(() => {
    latestOnClose.current = onClose;
  }, [onClose]);

  const close = useCallback((): void => {
    const shown = box.current;
    if (isClosing.current || shown === null) {
      return;
    }
    isClosing.current = true;
    void fadeOutQuickly(shown).then(() => latestOnClose.current());
  }, []);

  // The same function at every render: React runs a new one again, and the
  // topic would fade in and take the focus each time its caller rendered.
  const enter = useCallback(
    (shown: HTMLDivElement) => {
      box.current = shown;
      fadeInQuickly(shown);
      shown.focus({ preventScroll: true });

      // Heard on the box and not on the page: Escape pressed in a question
      // the topic asked, which is drawn outside the box, is that question's.
      const listening = new AbortController();
      shown.addEventListener(
        'keydown',
        ({ key }) => {
          if (key === 'Escape') {
            close();
          }
        },
        { signal: listening.signal }
      );

      return () => {
        listening.abort();
        box.current = null;
      };
    },
    [close]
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
      <div className="min-h-0 overflow-y-auto">{children}</div>
      <div className="flex justify-end px-5 py-1.5">
        <button type="button" onClick={close} className={cn(SMALL_BUTTON_CLASS, 'h-7 px-2')}>
          <X aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
          Close topic
        </button>
      </div>
    </div>
  );
};
