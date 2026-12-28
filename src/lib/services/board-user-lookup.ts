/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardStandingOf } from '@/lib/board/board-standing';
import type { BoardStanding } from '@/lib/board/board-standing';
import type { BoardUserKey } from '@/lib/board/board-user-key';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import type { UserRoleRecord } from '@/lib/types/domain/user';

import { BoardRuleError } from './board-rules';

const NO_SUCH_USERNAME_MESSAGE = 'No user has that username.';
const NO_SUCH_EMAIL_MESSAGE = 'No user has that email.';

/** A user as a board form names them, with the board's row for them if there is one. */
export interface NamedBoardUser {
  user: UserRoleRecord;
  member: BoardMemberRecord | null;
}

/**
 * The user an email or a username names, with their member row. Refuses one
 * nobody has, in words written for whoever typed it.
 */
export const requireBoardUserBy = async (key: BoardUserKey): Promise<NamedBoardUser> => {
  const user =
    'email' in key
      ? await UserRepository.findRoleByEmail(key.email)
      : await UserRepository.findRoleByUsername(key.username);
  if (!user) {
    throw new BoardRuleError(
      'NOT_FOUND',
      'email' in key ? NO_SUCH_EMAIL_MESSAGE : NO_SUCH_USERNAME_MESSAGE
    );
  }

  return { user, member: await BoardMemberRepository.findByUserId(user.id) };
};

/**
 * The user a username names, with their member row. Refuses a username
 * nobody has, in words written for whoever typed it.
 */
export const requireBoardUser = (username: string): Promise<NamedBoardUser> =>
  requireBoardUserBy({ username });

/** A user by id, with their member row; `null` for an account that is no longer stored. */
export const storedBoardUserOf = async (userId: string): Promise<NamedBoardUser | null> => {
  const user = await UserRepository.findById(userId);

  return user && { user, member: await BoardMemberRepository.findByUserId(userId) };
};

/**
 * The standing of a stored user, as their account and their member row are
 * stored now: what a change to someone else is decided from, and what the
 * draft module asks before it keeps a draft.
 *
 * @returns `null` for an account that is no longer stored.
 */
export const storedBoardStandingOf = async (userId: string): Promise<BoardStanding | null> => {
  const stored = await storedBoardUserOf(userId);

  return stored && boardStandingOf(stored.user, stored.member);
};
