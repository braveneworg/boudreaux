/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';
import type { UserRoleRecord } from '@/lib/types/domain/user';
import { isAdminRole } from '@/lib/utils/roles';

const NO_SUCH_USER_MESSAGE = 'No user has that username.';

/** A user by username with their member row, or the refusal for there being no such user. */
const requireUser = async (
  username: string
): Promise<{ user: UserRoleRecord; member: BoardMemberRecord | null }> => {
  const user = await UserRepository.findRoleByUsername(username);
  if (!user) {
    throw new DataError('NOT_FOUND', NO_SUCH_USER_MESSAGE);
  }

  return { user, member: await BoardMemberRepository.findByUserId(user.id) };
};

/** Why a user cannot be made a moderator, or `null` when they can. */
const grantRefusal = (user: UserRoleRecord, member: BoardMemberRecord | null): string | null => {
  if (user.banned === true) {
    return 'That account is suspended, so it cannot be made a moderator.';
  }

  if (isAdminRole(user.role)) {
    return 'That user is an admin, who can already moderate the board.';
  }

  if (member !== null && member.removedAt !== null) {
    return 'That user was removed from the board. Let them back first.';
  }

  return member?.role === 'MODERATOR' ? 'That user is already a moderator.' : null;
};

/**
 * Who moderates the board and who was removed from it (ADR-0032), as an
 * admin manages them. A moderator is a board role, apart from the site role:
 * a manager can hold it too. Every method is for an admin; the action gate
 * decides that. Messages here are written for the admin and shown as is.
 */
export class BoardMemberService {
  /** Every moderator and every removed member, the most recently changed first. */
  static async list(): Promise<BoardMemberRow[]> {
    const members = await BoardMemberRepository.findModeratorsAndRemoved();

    return members.map(({ userId, role, removedAt, user }) => ({
      userId,
      username: user.username,
      role,
      removedAt: removedAt?.toISOString() ?? null,
    }));
  }

  /**
   * Make a user a moderator. Refuses an unknown username, a suspended
   * account, an admin, a member removed from the board and a moderator.
   */
  static async grantModerator(username: string): Promise<void> {
    const { user, member } = await requireUser(username);

    const refusal = grantRefusal(user, member);
    if (refusal !== null) {
      throw new DataError('INVALID_INPUT', refusal);
    }

    await BoardMemberRepository.setRole(user.id, 'MODERATOR');
  }

  /** Return a moderator to a plain member. Refuses anyone who is not a moderator. */
  static async removeModerator(username: string): Promise<void> {
    const { user, member } = await requireUser(username);

    if (member?.role !== 'MODERATOR') {
      throw new DataError('INVALID_INPUT', 'That user is not a moderator.');
    }

    await BoardMemberRepository.setRole(user.id, 'MEMBER');
  }

  /** Let a removed member back: their messages and topics show again. */
  static async restore(userId: string): Promise<void> {
    const member = await BoardMemberRepository.findByUserId(userId);
    if (member === null || member.removedAt === null) {
      throw new DataError('INVALID_INPUT', 'That member is not removed from the board.');
    }

    await BoardModerationRepository.restoreMember(userId);
  }
}
