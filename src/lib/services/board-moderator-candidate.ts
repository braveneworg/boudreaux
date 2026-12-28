/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardUserKey } from '@/lib/board/board-user-key';

import { BoardRuleError } from './board-rules';
import { requireBoardUserBy } from './board-user-lookup';

import type { NamedBoardUser } from './board-user-lookup';

const NO_USERNAME_MESSAGE = 'That user has no username yet. Ask them to choose one first.';
const SUSPENDED_MESSAGE = 'That account is suspended, so it cannot be made a moderator.';

/** A user whose account lets them be made a moderator, with the username they are listed under. */
export interface ModeratorCandidate extends NamedBoardUser {
  username: string;
}

/**
 * The user an admin names to make a moderator, by their email or their
 * username. Refuses, in words written for the admin, one nobody has, a user
 * with no username (a moderator is listed, and the role taken back, by it)
 * and a suspended account. What their standing on the board admits is the
 * standing service's to decide.
 */
export const requireModeratorCandidate = async (key: BoardUserKey): Promise<ModeratorCandidate> => {
  const { user, member } = await requireBoardUserBy(key);
  if (user.username === null) {
    throw new BoardRuleError('INVALID_INPUT', NO_USERNAME_MESSAGE);
  }
  if (user.banned === true) {
    throw new BoardRuleError('INVALID_INPUT', SUSPENDED_MESSAGE);
  }

  return { user, member, username: user.username };
};
