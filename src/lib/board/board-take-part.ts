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

/** What stops a signed-in user from taking part, though they may read. */
type Impediment = 'removed' | 'nameless';

/**
 * The rule for who may take part, stated once: what stops a signed-in user,
 * or `null` when nothing does. One a moderator removed is stopped whatever
 * else is true of them, and so is one with no username for their messages
 * to carry.
 */
const impedimentOf = ({ isRemoved, username }: BoardViewer): Impediment | null => {
  if (isRemoved) {
    return 'removed';
  }

  return username === null ? 'nameless' : null;
};

/** What one impediment is told as: on the page before a write, and by a write that was refused. */
interface ImpedimentWords {
  onPage: BoardTakePartRefusal;
  onWrite: string;
}

const wordsFor = (impediment: Impediment): ImpedimentWords => {
  switch (impediment) {
    case 'removed':
      return {
        onPage: { message: BOARD_MEMBER_REMOVED_MESSAGE },
        onWrite: BOARD_MEMBER_REMOVED_MESSAGE,
      };
    case 'nameless':
      return {
        onPage: {
          message: 'Choose a username on your profile to take part.',
          href: '/profile',
          linkLabel: 'Open your profile',
        },
        onWrite: 'Choose a username on your profile before you post.',
      };
    default: {
      // Unreachable while every impediment has a case above; a new one
      // stops this assignment compiling.
      const unhandled: never = impediment;
      return unhandled;
    }
  }
};

const SIGN_IN: BoardTakePartRefusal = {
  message: 'Sign in to take part on the board.',
  href: `/signin?callbackUrl=${encodeURIComponent(BOARD_PATH)}`,
  linkLabel: 'Sign in',
};

/**
 * Why a reader cannot take part on the board, or `null` when they can. The
 * page reads it to say so before the reader writes a message: every write
 * asks the same rule again (`boardTakePartWriteRefusal`), and its answer is
 * the one that counts.
 *
 * @param viewer - The reader as the board sees them; `null` for a guest.
 */
export const boardTakePartRefusal = (viewer: BoardViewer | null): BoardTakePartRefusal | null => {
  if (viewer === null) {
    return SIGN_IN;
  }

  const impediment = impedimentOf(viewer);

  return impediment === null ? null : wordsFor(impediment).onPage;
};

/**
 * What a write by a signed-in user is refused with, or `null` when they may
 * take part. The rule is the page's (`boardTakePartRefusal`); only the
 * words differ.
 */
export const boardTakePartWriteRefusal = (viewer: BoardViewer): string | null => {
  const impediment = impedimentOf(viewer);

  return impediment === null ? null : wordsFor(impediment).onWrite;
};
