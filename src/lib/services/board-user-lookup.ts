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
const SEVERAL_EMAILS_MESSAGE =
  'More than one account has that email. Name the user by their username.';

/** A user as a board form names them, with the board's row for them if there is one. */
export interface NamedBoardUser {
  user: UserRoleRecord;
  member: BoardMemberRecord | null;
}

/**
 * The one user with an email, whatever its case. Two accounts can hold one
 * address in different capitals; neither is picked for the admin.
 */
const userWithEmail = async (email: string): Promise<UserRoleRecord | null> => {
  const [user, another] = await UserRepository.findRolesByEmail(email);
  if (another) {
    throw new BoardRuleError('INVALID_INPUT', SEVERAL_EMAILS_MESSAGE);
  }

  return user ?? null;
};

/**
 * The user an email or a username names, with their member row. Refuses one
 * nobody has, and an email more than one account has, in words written for
 * whoever typed it.
 */
export const requireBoardUserBy = async (key: BoardUserKey): Promise<NamedBoardUser> => {
  const [user, nobody] =
    'email' in key
      ? [await userWithEmail(key.email), NO_SUCH_EMAIL_MESSAGE]
      : [await UserRepository.findRoleByUsername(key.username), NO_SUCH_USERNAME_MESSAGE];
  if (!user) {
    throw new BoardRuleError('NOT_FOUND', nobody);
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
