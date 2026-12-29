/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { MouseEvent, ReactNode } from 'react';

import { useSearchParams } from 'next/navigation';

import { boardHref, readBoardLocation } from '@/lib/board/board-paths';
import type { BoardLocation } from '@/lib/board/board-paths';

/** Go to an address on the board without a navigation: the page is already here. */
const goTo = (href: string): void => {
  globalThis.history.pushState(null, '', href);
};

/** Where the reader is on the board, and the way to somewhere else on it. */
export interface BoardLocationControls extends BoardLocation {
  /**
   * Open a place on the board. It is added to the browser's history, so Back
   * returns to what was open before; the page itself is not fetched again.
   * The tag or category the list is narrowed to is kept unless `next` names
   * another, or `null` for none.
   */
  go: (next: Partial<BoardLocation>) => void;
}

/**
 * Where the reader is on the message board, read from the address. The
 * router follows `history.pushState`, so every reader of this hook renders
 * again when {@link BoardLocationControls.go} is called.
 */
export const useBoardLocation = (): BoardLocationControls => {
  const location = readBoardLocation(useSearchParams());
  const { pick } = location;

  return { ...location, go: (next) => goTo(boardHref({ pick, ...next })) };
};

interface BoardLinkProps {
  /**
   * The place the link opens. The tag or category the list is narrowed to is
   * kept unless this names another, or `null` for none.
   */
  to: Partial<BoardLocation>;
  /** Whether the reader is at that place now. */
  current?: boolean;
  /** The link's accessible name, where its text alone does not read well. */
  label?: string;
  className?: string;
  /** Called when a plain click has opened the place: a dialog the link is in shuts here. */
  onGo?: () => void;
  children: ReactNode;
}

/** A click the browser should handle itself: a new tab, a new window, a download. */
export const isModifiedClick = ({
  button,
  metaKey,
  ctrlKey,
  shiftKey,
  altKey,
}: MouseEvent): boolean => button !== 0 || metaKey || ctrlKey || shiftKey || altKey;

/**
 * A link to a place on the board. It is a real link, so it works before the
 * page has hydrated, opens in a new tab on a modified click and can be
 * copied. A plain click opens the place in the page.
 */
export const BoardLink = ({
  to,
  current = false,
  label,
  className,
  onGo,
  children,
}: BoardLinkProps) => {
  const { pick } = readBoardLocation(useSearchParams());
  const href = boardHref({ pick, ...to });

  return (
    <a
      href={href}
      aria-current={current ? 'true' : undefined}
      aria-label={label}
      className={className}
      onClick={(event) => {
        if (isModifiedClick(event)) return;

        event.preventDefault();
        goTo(href);
        onGo?.();
      }}
    >
      {children}
    </a>
  );
};
