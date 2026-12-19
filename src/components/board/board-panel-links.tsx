/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import Link from 'next/link';

import {
  ArrowUpRight,
  Flag,
  Images,
  Megaphone,
  Paperclip,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

import { BOARD_MODERATORS_PATH, BOARD_REPORTED_MEMBERS_PATH } from '@/lib/board/board-paths';
import type { BoardView } from '@/lib/board/board-paths';
import { SUBMISSIONS_PATH } from '@/lib/community/community-paths';
import { cn } from '@/lib/utils';

import { BoardLink } from './use-board-location';

import type { LucideIcon } from 'lucide-react';

interface BoardPanelLinksProps {
  /** The topic the address names, kept in each link so Back returns to it. */
  topicId: string | null;
  /** The view that is open, marked in its link. */
  view: BoardView | null;
  /** How many announcements the reader has not opened. */
  unread: number;
  /** How many messages await approval; `null` for a reader who is not a moderator. */
  held: number | null;
  /** Whether the reader is an admin, who alone can open the board's admin pages. */
  isAdmin: boolean;
}

const ROW_CLASS =
  'flex min-h-13 items-center gap-2.5 border-b-2 border-black px-4 text-[17px] font-semibold text-zinc-950 no-underline hover:text-zinc-950 focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-black';

const BADGE_CLASS = 'bg-black px-2.25 py-px text-sm font-bold whitespace-nowrap text-zinc-50';

/** A page off the board that a row leads to. */
interface PanelPage {
  href: string;
  label: string;
  Icon: LucideIcon;
}

/** The board's admin pages: where moderators are named and a removed member is let back. */
const ADMIN_PAGES: PanelPage[] = [
  { href: BOARD_MODERATORS_PATH, label: 'Moderators and removed members', Icon: ShieldCheck },
  { href: BOARD_REPORTED_MEMBERS_PATH, label: 'Reported members', Icon: Flag },
];

/** The community page, where the submissions are. */
const SUBMISSIONS_PAGE: PanelPage = {
  href: SUBMISSIONS_PATH,
  label: 'User submitted content',
  Icon: Images,
};

/**
 * The rows above the topics: the announcements with a count of the unread
 * ones, for a moderator the messages awaiting approval and who can attach
 * video and audio, for an admin the
 * pages where moderators are named and a removed member is let back, and
 * the way on to the community page, where the submissions are.
 */
export const BoardPanelLinks = ({ topicId, view, unread, held, isAdmin }: BoardPanelLinksProps) => (
  <>
    <BoardLink
      to={{ topicId, view: 'announcements' }}
      current={view === 'announcements'}
      label={unread > 0 ? `Announcements, ${unread} unread` : undefined}
      className={cn(ROW_CLASS, 'bg-(--card-accent-soft)')}
    >
      <Megaphone aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex-1">Announcements</span>
      {unread > 0 && (
        <span className={cn(BADGE_CLASS, 'shadow-[3px_3px_0_0_var(--color-menu-item-yellow-300)]')}>
          {unread} unread
        </span>
      )}
    </BoardLink>
    {held !== null && (
      <BoardLink
        to={{ topicId, view: 'held' }}
        current={view === 'held'}
        label={`Awaiting approval, ${held} ${held === 1 ? 'message' : 'messages'}`}
        className={cn(ROW_CLASS, 'bg-menu-item-yellow-100')}
      >
        <ShieldAlert aria-hidden="true" className="size-5 shrink-0" />
        <span className="flex-1">Awaiting approval</span>
        <span className={BADGE_CLASS}>{held}</span>
      </BoardLink>
    )}
    {held !== null && (
      <BoardLink
        to={{ topicId, view: 'attaching' }}
        current={view === 'attaching'}
        className={cn(ROW_CLASS, 'bg-white')}
      >
        <Paperclip aria-hidden="true" className="size-5 shrink-0" />
        <span className="flex-1">Who can attach</span>
      </BoardLink>
    )}
    {[...(isAdmin ? ADMIN_PAGES : []), SUBMISSIONS_PAGE].map(({ href, label, Icon }) => (
      <Link key={href} href={href} className={cn(ROW_CLASS, 'bg-white')}>
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <span className="flex-1">{label}</span>
        <ArrowUpRight aria-hidden="true" className="size-5 shrink-0" />
      </Link>
    ))}
  </>
);
