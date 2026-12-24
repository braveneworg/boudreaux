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
 * Why a reader cannot take part on the board, or `null` when they can. The
 * page reads it to say so before the reader writes a message: the services
 * apply the same rules on every call, and theirs are the ones that count.
 *
 * @param viewer - The reader as the board sees them; `null` for a guest.
 */
export const boardTakePartRefusal = (viewer: BoardViewer | null): BoardTakePartRefusal | null => {
  if (viewer === null) {
    return {
      message: 'Sign in to take part on the board.',
      href: `/signin?callbackUrl=${encodeURIComponent(BOARD_PATH)}`,
      linkLabel: 'Sign in',
    };
  }

  if (viewer.isRemoved) {
    return { message: BOARD_MEMBER_REMOVED_MESSAGE };
  }

  return viewer.username === null
    ? {
        message: 'Choose a username on your profile to take part.',
        href: '/profile',
        linkLabel: 'Open your profile',
      }
    : null;
};
