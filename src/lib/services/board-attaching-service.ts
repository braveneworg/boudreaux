/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardStandingOf } from '@/lib/board/board-standing';
import type { BoardStanding } from '@/lib/board/board-standing';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import type { BoardAttachingRow, BoardViewer } from '@/lib/types/domain/board';
import { DataError } from '@/lib/types/domain/errors';
import { isAdminRole } from '@/lib/utils/roles';

import { BoardAttachmentService } from './board-attachment-service';
import { assertModerator, BoardForbiddenError } from './board-rules';
import { requireBoardUser } from './board-user-lookup';

import type { NamedBoardUser } from './board-user-lookup';

const NOT_ALLOWED_MESSAGE = 'No moderator has let that user attach.';
const ALLOW_FIRST_MESSAGE = 'Let that user attach first.';

/**
 * Why a user cannot be let attach, or `null` when they can. Removed outranks
 * the rest: a removed member attaches nothing, an admin included.
 */
const allowRefusal = ({ user, member }: NamedBoardUser): string | null => {
  if (user.banned === true) {
    return 'That account is suspended, so it cannot be let attach.';
  }

  if (member !== null && member.removedAt !== null) {
    return 'That user was removed from the board. An admin has to let them back first.';
  }

  if (isAdminRole(user.role)) {
    return 'That user is an admin, who can already attach.';
  }

  if (member === null) {
    return null;
  }

  if (member.role === 'MODERATOR') {
    return 'That user is a moderator, who can already attach.';
  }

  return member.attachAllowedAt === null ? null : 'That user can already attach.';
};

/**
 * The standings of a member who attaches by a moderator's leave alone. A
 * moderator and an admin attach without it, and a member removed from the
 * board not at all, so none of them is listed, whatever their row still
 * says.
 */
const ATTACHES_BY_LEAVE: ReadonlySet<BoardStanding> = new Set(['attaching', 'exempt']);

/**
 * Who may attach video and audio to a message (ADR-0034). A moderator lets a
 * member attach and takes that back; what such a member attaches is held for
 * a moderator until an admin, and only an admin, exempts them. Moderators
 * and admins attach without being let. Messages here are written for the
 * moderator and shown as is.
 */
export class BoardAttachingService {
  /**
   * The members who attach because a moderator let them, the most recently
   * let first. Moderators only.
   */
  static async list(viewer: BoardViewer): Promise<BoardAttachingRow[]> {
    assertModerator(viewer);

    const members = await BoardMemberRepository.findAllowedToAttach();

    return members
      .map((member) => ({ member, standing: boardStandingOf(member.user, member) }))
      .filter(({ standing }) => ATTACHES_BY_LEAVE.has(standing))
      .map(({ member: { userId, user }, standing }) => ({
        userId,
        username: user.username,
        exempt: standing === 'exempt',
      }));
  }

  /**
   * Let the user with a username attach. Moderators only. Refuses an unknown
   * username, a suspended account, a member removed from the board, and
   * anyone who can attach already.
   */
  static async allow(viewer: BoardViewer, username: string, now: Date = new Date()): Promise<void> {
    assertModerator(viewer);

    const named = await requireBoardUser(username);
    const refusal = allowRefusal(named);
    if (refusal !== null) {
      throw new DataError('INVALID_INPUT', refusal);
    }

    await BoardMemberRepository.allowAttaching(named.user.id, viewer.id, now);
  }

  /**
   * Take a member's leave to attach back, and any exemption with it, and
   * discard the draft they can no longer post. Moderators only.
   */
  static async disallow(viewer: BoardViewer, username: string): Promise<void> {
    assertModerator(viewer);

    const { user, member } = await requireBoardUser(username);
    if (member === null || member.attachAllowedAt === null) {
      throw new DataError('INVALID_INPUT', NOT_ALLOWED_MESSAGE);
    }

    await BoardMemberRepository.disallowAttaching(user.id);
    await BoardAttachmentService.discardIfHolderCannotAttach(user.id);
  }

  /**
   * Exempt a member's attachments from approval, so they are public at once,
   * or stop exempting them. Admins only: a moderator who is not an admin is
   * refused, and so is an admin who was removed from the board. The member
   * must already be let attach.
   */
  static async setExempt(
    viewer: BoardViewer,
    username: string,
    exempt: boolean,
    now: Date = new Date()
  ): Promise<void> {
    if (!viewer.isAdmin || viewer.isRemoved) {
      throw new BoardForbiddenError();
    }

    const { user, member } = await requireBoardUser(username);
    if (member === null || member.attachAllowedAt === null) {
      throw new DataError('INVALID_INPUT', ALLOW_FIRST_MESSAGE);
    }

    await BoardMemberRepository.setAttachExempt(
      user.id,
      exempt ? { by: viewer.id, at: now } : null
    );
  }
}
