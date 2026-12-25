/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_MEMBER_REMOVED_MESSAGE } from '@/lib/constants/board';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BOARD_PATH } from './board-paths';

/** Why a reader cannot post, start a topic or vote, and where that is put right. */
export interface BoardTakePartRefusal {
  /** What to tell the reader. */
  message: string;
  /** Where they can put it right; absent when nowhere can. */
  href?: string;
  /** What the link to `href` says. */
  linkLabel?: string;
}

/**
 * What bars a signed-in member from taking part, though they may read. A
 * removal bars them whatever else is true of them.
 */
export type BoardTakePartBar = 'removed' | 'nameless';

/**
 * The rule for who may take part, stated once: what bars a member, or
 * `null` when nothing does. The page reads it to say so before the member
 * writes, and every write asks it again (`assertCanTakePart`), in its own
 * words. One a moderator removed is barred, and so is one with no username
 * for their messages to carry.
 */
export const boardTakePartBar = ({ isRemoved, username }: BoardViewer): BoardTakePartBar | null => {
  if (isRemoved) {
    return 'removed';
  }

  return username === null ? 'nameless' : null;
};

const SIGN_IN: BoardTakePartRefusal = {
  message: 'Sign in to take part on the board.',
  href: `/signin?callbackUrl=${encodeURIComponent(BOARD_PATH)}`,
  linkLabel: 'Sign in',
};

/** What the page tells a member of what bars them, and where they can put it right. */
const barRefusal = (bar: BoardTakePartBar): BoardTakePartRefusal => {
  switch (bar) {
    case 'removed':
      return { message: BOARD_MEMBER_REMOVED_MESSAGE };
    case 'nameless':
      return {
        message: 'Choose a username on your profile to take part.',
        href: '/profile',
        linkLabel: 'Open your profile',
      };
  }
};

/**
 * Why a reader cannot take part on the board, or `null` when they can. The
 * page reads it to say so before the reader writes a message: the services
 * apply the same rule on every call, and theirs is the one that counts.
 *
 * @param viewer - The reader as the board sees them; `null` for a guest.
 */
export const boardTakePartRefusal = (viewer: BoardViewer | null): BoardTakePartRefusal | null => {
  if (viewer === null) {
    return SIGN_IN;
  }

  const bar = boardTakePartBar(viewer);

  return bar === null ? null : barRefusal(bar);
};
