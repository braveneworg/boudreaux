/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import Link from 'next/link';

import {
  Archive,
  ArrowUpRight,
  Flag,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from 'lucide-react';

import {
  BOARD_ARCHIVE_PATH,
  BOARD_MODERATORS_PATH,
  BOARD_REMOVED_MEMBERS_PATH,
  BOARD_REPORTED_MEMBERS_PATH,
} from '@/lib/board/board-paths';
import type { BoardView } from '@/lib/board/board-paths';
import { cn } from '@/lib/utils';

import { BoardLink, isModifiedClick } from './use-board-location';

import type { LucideIcon } from 'lucide-react';

interface BoardModeratorMenuRowsProps {
  /** The topic the address names, kept in each link so Back returns to it. */
  topicId: string | null;
  /** The view that is open, marked in its link. */
  view: BoardView | null;
  /** How many messages await approval. */
  held: number;
  /** Whether the reader is an admin, who alone can open the board's admin pages. */
  isAdmin: boolean;
  /**
   * Told when the reader chooses a row, to go to it here, so the menu shuts.
   * A row opened in a new tab leaves the reader where they are.
   */
  onChosen: () => void;
}

const ROW_CLASS =
  'flex min-h-11 items-center gap-2.5 border-b-2 border-black px-4 text-[17px] font-semibold text-zinc-950 no-underline hover:text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-black';

const BADGE_CLASS = 'bg-black px-2.25 py-px text-sm font-bold whitespace-nowrap text-zinc-50';

/** A page off the board that a row leads to. */
interface MenuPage {
  href: string;
  label: string;
  Icon: LucideIcon;
}

/**
 * A moderator's pages off the board: what was deleted, to restore it, and
 * who was removed, to let them back.
 */
const MODERATOR_PAGES: MenuPage[] = [
  { href: BOARD_ARCHIVE_PATH, label: 'Archive', Icon: Archive },
  { href: BOARD_REMOVED_MEMBERS_PATH, label: 'Removed members', Icon: UserX },
];

/** The board's admin pages: where moderators are named, and where the reported are listed. */
const ADMIN_PAGES: MenuPage[] = [
  { href: BOARD_MODERATORS_PATH, label: 'Moderators', Icon: ShieldCheck },
  { href: BOARD_REPORTED_MEMBERS_PATH, label: 'Reported members', Icon: Flag },
];

/**
 * The rows of a moderator's menu (`BoardModeratorMenu`), each a link: the
 * messages awaiting approval, who can attach video and audio, the archive
 * and the removed members, and for an admin the pages where moderators are
 * named and the reported are listed.
 *
 * No row leads to the announcements: they are a view reached by its address.
 */
export const BoardModeratorMenuRows = ({
  topicId,
  view,
  held,
  isAdmin,
  onChosen,
}: BoardModeratorMenuRowsProps) => (
  <>
    <BoardLink
      to={{ topicId, view: 'held' }}
      current={view === 'held'}
      label={`Awaiting approval, ${held} ${held === 1 ? 'message' : 'messages'}`}
      className={cn(ROW_CLASS, 'bg-menu-item-yellow-100')}
      onGo={onChosen}
    >
      <ShieldAlert aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex-1">Awaiting approval</span>
      <span className={BADGE_CLASS}>{held}</span>
    </BoardLink>
    <BoardLink
      to={{ topicId, view: 'attaching' }}
      current={view === 'attaching'}
      className={cn(ROW_CLASS, 'bg-white')}
      onGo={onChosen}
    >
      <Paperclip aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex-1">Who can attach</span>
    </BoardLink>
    {[...MODERATOR_PAGES, ...(isAdmin ? ADMIN_PAGES : [])].map(({ href, label, Icon }) => (
      <Link
        key={href}
        href={href}
        onClick={(event) => {
          if (!isModifiedClick(event)) {
            onChosen();
          }
        }}
        className={cn(ROW_CLASS, 'bg-white')}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <span className="flex-1">{label}</span>
        <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
      </Link>
    ))}
  </>
);
