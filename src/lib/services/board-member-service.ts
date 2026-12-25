/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';
import { isAdminRole } from '@/lib/utils/roles';

import { withBoardAttachmentsRepublished } from './board-attachment-moderation';
import { BoardAttachmentService } from './board-attachment-service';
import { requireBoardUser } from './board-user-lookup';

import type { NamedBoardUser } from './board-user-lookup';

/**
 * Why a user cannot be made a moderator, or `null` when they can. Removed
 * outranks the rest: a removed member moderates nothing, an admin included.
 */
const grantRefusal = ({ user, member }: NamedBoardUser): string | null => {
  if (user.banned === true) {
    return 'That account is suspended, so it cannot be made a moderator.';
  }

  if (member !== null && member.removedAt !== null) {
    return 'That user was removed from the board. Let them back first.';
  }

  if (isAdminRole(user.role)) {
    return 'That user is an admin, who can already moderate the board.';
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
  /** Every moderator and every removed member: the removed first, then the moderators by name. */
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
    const named = await requireBoardUser(username);
    const { user } = named;

    const refusal = grantRefusal(named);
    if (refusal !== null) {
      throw new DataError('INVALID_INPUT', refusal);
    }

    await BoardMemberRepository.setRole(user.id, 'MODERATOR');
  }

  /**
   * Return a moderator to a plain member, and discard the draft they can no
   * longer post: a moderator attaches by their role, so one no moderator
   * had let attach can attach no more. Refuses anyone who is not a
   * moderator.
   */
  static async removeModerator(username: string): Promise<void> {
    const { user, member } = await requireBoardUser(username);

    if (member?.role !== 'MODERATOR') {
      throw new DataError('INVALID_INPUT', 'That user is not a moderator.');
    }

    await BoardMemberRepository.setRole(user.id, 'MEMBER');
    await BoardAttachmentService.discardIfHolderCannotAttach(user.id);
  }

  /**
   * Let a removed member back: their messages and topics show again, with
   * the files of their attachments back on the CDN first.
   */
  static async restore(userId: string): Promise<void> {
    const member = await BoardMemberRepository.findByUserId(userId);
    if (member === null || member.removedAt === null) {
      throw new DataError('INVALID_INPUT', 'That member is not removed from the board.');
    }

    await withBoardAttachmentsRepublished(userId, () =>
      BoardModerationRepository.restoreMember(userId)
    );
  }
}
