/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import type { ReactNode } from 'react';

import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

import type { BoardModeratorMenuState } from './use-board-moderator-menu';

const MENU_NAME = 'Moderator menu';

/** One of the button's three bars. Open, the outer two cross and the middle one goes. */
const BAR_CLASS =
  'absolute left-0 h-0.75 w-full bg-current transition-[translate,rotate,scale] duration-200 motion-reduce:transition-none';

/**
 * How the menu's box slides, as a message's thread does: it has no padding,
 * border or margin of its own, or it could not shrink to nothing.
 */
const MENU_SLIDE_CLASS =
  'overflow-hidden motion-safe:data-[state=closed]:animate-collapsible-up motion-safe:data-[state=open]:animate-collapsible-down';

/** What the button is called, with what waits inside a menu that is shut. */
const menuLabel = (held: number, unread: number): string =>
  [
    MENU_NAME,
    ...(held > 0 ? [`${held} awaiting approval`] : []),
    ...(unread > 0 ? [`${unread} unread ${unread === 1 ? 'announcement' : 'announcements'}`] : []),
  ].join(', ');

interface BoardModeratorMenuButtonProps {
  /** The menu the button opens and shuts (`useBoardModeratorMenu`). */
  menu: BoardModeratorMenuState;
  /** How many messages await approval. */
  held: number;
  /** How many announcements the reader has not opened. */
  unread: number;
}

/**
 * The button at the top of the topics that opens a moderator's menu and
 * shuts it: three bars that cross while the menu is open, when the button
 * also stays pressed in. It carries a count of what waits in the menu,
 * which a shut menu would otherwise hide.
 */
export const BoardModeratorMenuButton = ({ menu, held, unread }: BoardModeratorMenuButtonProps) => {
  const { id, isOpen, buttonRef, toggle } = menu;
  const waiting = held + unread;

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={menuLabel(held, unread)}
      aria-expanded={isOpen}
      aria-controls={isOpen ? id : undefined}
      onClick={toggle}
      className={cn(
        'relative grid size-10 shrink-0 place-items-center border-2 border-black transition-[translate,box-shadow,background-color] duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-black motion-reduce:transition-none',
        isOpen
          ? 'text-menu-item-yellow-200 translate-x-0.5 translate-y-0.5 bg-black'
          : 'shadow-zine-sm hover:bg-menu-item-yellow-100 bg-zinc-50 text-zinc-950'
      )}
    >
      <span aria-hidden="true" className="relative block h-4.25 w-5">
        <span className={cn(BAR_CLASS, 'top-0', isOpen && 'translate-y-1.75 rotate-45')} />
        <span className={cn(BAR_CLASS, 'top-1.75', isOpen && 'scale-x-0')} />
        <span className={cn(BAR_CLASS, 'top-3.5', isOpen && '-translate-y-1.75 -rotate-45')} />
      </span>
      {waiting > 0 && (
        <span
          aria-hidden="true"
          className="bg-menu-item-yellow-300 absolute -top-2.5 -right-2.5 grid h-5.5 min-w-5.5 rotate-6 place-items-center border-2 border-black px-1 text-xs leading-none font-bold text-zinc-950"
        >
          {waiting}
        </span>
      )}
    </button>
  );
};

interface BoardModeratorMenuProps {
  /** The menu these are the rows of (`useBoardModeratorMenu`). */
  menu: BoardModeratorMenuState;
  /** The menu's rows, each a link that shuts the menu when it is chosen. */
  children: ReactNode;
}

/**
 * A moderator's rows, in a box that slides open over the topics and shut
 * again. It lies over the list and takes no room from it, so the list shows
 * as many topics with the menu open as with it shut. In a window too short
 * for every row, the box is as tall as the room under the button and its
 * rows scroll.
 *
 * What opens it and what shuts it is `useBoardModeratorMenu`'s.
 */
export const BoardModeratorMenu = ({ menu, children }: BoardModeratorMenuProps) => (
  <Collapsible
    open={menu.isOpen}
    className="pointer-events-none absolute inset-x-0 top-0 z-20 flex max-h-full flex-col pr-3 pl-4"
  >
    <CollapsibleContent
      id={menu.id}
      className={cn(MENU_SLIDE_CLASS, 'pointer-events-auto flex min-h-0 flex-col')}
    >
      {/* Room for the box's shadow, which the slide would cut off. */}
      <div className="flex min-h-0 flex-col pr-1 pb-1">
        <nav
          ref={menu.boxRef}
          aria-label={MENU_NAME}
          className="shadow-zine-sm min-h-0 overflow-y-auto border-2 border-black bg-zinc-50 [&>a:last-child]:border-b-0"
        >
          {children}
        </nav>
      </div>
    </CollapsibleContent>
  </Collapsible>
);
