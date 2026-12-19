/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';
import type { UserRoleRecord } from '@/lib/types/domain/user';

const NO_SUCH_USER_MESSAGE = 'No user has that username.';

/** A user as a board form names them, with the board's row for them if there is one. */
export interface NamedBoardUser {
  user: UserRoleRecord;
  member: BoardMemberRecord | null;
}

/**
 * The user a username names, with their member row. Refuses a username
 * nobody has, in words written for whoever typed it.
 */
export const requireBoardUser = async (username: string): Promise<NamedBoardUser> => {
  const user = await UserRepository.findRoleByUsername(username);
  if (!user) {
    throw new DataError('NOT_FOUND', NO_SUCH_USER_MESSAGE);
  }

  return { user, member: await BoardMemberRepository.findByUserId(user.id) };
};
