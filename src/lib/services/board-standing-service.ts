/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import {
  boardAttachesOf,
  boardStandingOf,
  boardStandingRefusal,
  holdsLeaveToAttach,
  holdsModeratorRole,
  isBoardAdmin,
  isRemovedFromBoard,
} from '@/lib/board/board-standing';
import type { BoardStanding, BoardStandingChange } from '@/lib/board/board-standing';
import type { BoardUserKey } from '@/lib/board/board-user-key';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type { BoardViewer } from '@/lib/types/domain/board';

import { BoardAttachmentFiles } from './board-attachment-files';
import { BoardAttachmentService } from './board-attachment-service';
import { requireModeratorCandidate } from './board-moderator-candidate';
import { assertModerator, BoardForbiddenError, BoardRuleError } from './board-rules';
import { requireBoardUser, storedBoardStandingOf, storedBoardUserOf } from './board-user-lookup';

const SUSPENDED_ATTACH_MESSAGE = 'That account is suspended, so it cannot be let attach.';
const SUSPENDED_SUPER_USER_MESSAGE =
  'That account is suspended, so it cannot be made a super user.';
const NO_APPROVED_MEDIA_MESSAGE = 'That message has no approved picture, video or audio.';
const NO_LEAVE_MESSAGE = 'No moderator has let that user attach.';
const LEAVE_FIRST_MESSAGE = 'Let that user attach first.';
const NOT_MODERATOR_MESSAGE = 'That user is not a moderator.';
const NOT_REMOVED_MESSAGE = 'That member is not removed from the board.';
const SELF_MESSAGE = 'You can’t remove yourself from the board.';
const MEMBER_GONE_MESSAGE = 'That member is no longer here.';

/** Refuse a change, in words written for whoever asked and shown as is. */
const refuse = (message: string, code: 'INVALID_INPUT' | 'NOT_FOUND' = 'INVALID_INPUT'): never => {
  throw new BoardRuleError(code, message);
};

/** Refuse a change that the standing of the member it is made to does not admit. */
const refuseByStanding = (change: BoardStandingChange, standing: BoardStanding): void => {
  const message = boardStandingRefusal(change, standing);
  if (message !== null) {
    refuse(message);
  }
};

/**
 * The one home of a change to a member's standing (`CONTEXT.md`): who can
 * attach (ADR-0034), who moderates and who is removed (ADR-0032). Each
 * method reads the member as stored at that moment, refuses what their
 * standing does not admit, writes, and ends what the new standing no longer
 * allows. A change that takes something from a member discards the draft
 * attachment of one who can attach no more: the draft module asks their
 * standing as it is stored after the change, so one who can still attach
 * keeps theirs. The messages of a removed member are hidden by the
 * removal's own write, and where the files of their attachments are, then
 * and when they are let back, is `BoardAttachmentFiles`'s to decide.
 *
 * Giving asks the standing, so removed outranks the rest. Taking back asks
 * what the member's row holds, whatever outranks it: a leave or a role that
 * decides nothing while they are removed is still theirs to lose.
 *
 * Refusals are `BoardRuleError`s, written for whoever asked and shown as
 * is. A member who is not a moderator gets a `BoardForbiddenError` from the
 * methods that take a viewer; the others are for an admin, which the action
 * gate decides.
 */
export class BoardStandingService {
  /**
   * Let the user with a username attach. Moderators only. Refuses an unknown
   * username, a suspended account, and anyone whose standing is not plain: a
   * removed member, and whoever can attach already.
   */
  static async allowAttaching(
    viewer: BoardViewer,
    username: string,
    now: Date = new Date()
  ): Promise<void> {
    assertModerator(viewer);

    const { user, member } = await requireBoardUser(username);
    if (user.banned === true) {
      refuse(SUSPENDED_ATTACH_MESSAGE);
    }

    refuseByStanding('allow-attaching', boardStandingOf(user, member));

    await BoardMemberRepository.allowAttaching(user.id, viewer.id, now);
  }

  /**
   * Take a member's leave to attach back, and any exemption with it, and
   * discard the draft they can no longer post. Moderators only. Refuses a
   * member whose row holds no leave.
   */
  static async disallowAttaching(viewer: BoardViewer, username: string): Promise<void> {
    assertModerator(viewer);

    const { user, member } = await requireBoardUser(username);
    if (!holdsLeaveToAttach(member)) {
      refuse(NO_LEAVE_MESSAGE);
    }

    await BoardMemberRepository.disallowAttaching(user.id);
    await BoardAttachmentService.discardIfHolderCannotAttach(user.id);
  }

  /**
   * Exempt a member's attachments from approval, so they are public at once,
   * or stop exempting them. Admins only: a moderator who is not an admin is
   * refused, and so is an admin who was removed from the board. The member's
   * row must hold a leave to attach.
   */
  static async setAttachExempt(
    viewer: BoardViewer,
    username: string,
    exempt: boolean,
    now: Date = new Date()
  ): Promise<void> {
    if (!isBoardAdmin(viewer)) {
      throw new BoardForbiddenError();
    }

    const { user, member } = await requireBoardUser(username);
    if (!holdsLeaveToAttach(member)) {
      refuse(LEAVE_FIRST_MESSAGE);
    }

    await BoardMemberRepository.setAttachExempt(
      user.id,
      exempt ? { by: viewer.id, at: now } : null
    );
  }

  /**
   * Make the author of an approved picture, video or audio file a super
   * user (ADR-0039). Moderators only, and only by a message: a member whose
   * uploads nobody approved is refused, as are a suspended account and a
   * removed member. It brings the leave to attach with it.
   */
  static async makeSuperUser(
    viewer: BoardViewer,
    messageId: string,
    now: Date = new Date()
  ): Promise<void> {
    assertModerator(viewer);

    const authorId = await BoardAttachmentFiles.authorOfApprovedMedia(messageId);
    const author = authorId && (await storedBoardUserOf(authorId));
    if (!author) {
      return refuse(NO_APPROVED_MEDIA_MESSAGE, 'NOT_FOUND');
    }

    const { user, member } = author;
    if (user.banned === true) {
      refuse(SUSPENDED_SUPER_USER_MESSAGE);
    }

    const standing = boardStandingOf(user, member);
    refuseByStanding('make-super-user', standing);

    if (standing === 'plain') {
      await BoardMemberRepository.allowAttachingExempt(user.id, viewer.id, now);
    } else if (boardAttachesOf(standing) !== 'freely') {
      await BoardMemberRepository.setAttachExempt(user.id, { by: viewer.id, at: now });
    }
  }

  /**
   * Make the user an email or a username names a moderator, and answer their
   * username. Refuses whom `requireModeratorCandidate` refuses, a removed
   * member, an admin and a moderator.
   */
  static async grantModerator(key: BoardUserKey): Promise<string> {
    const { user, member, username } = await requireModeratorCandidate(key);

    refuseByStanding('grant-moderator', boardStandingOf(user, member));
    await BoardMemberRepository.setRole(user.id, 'MODERATOR');

    return username;
  }

  /**
   * Return a moderator to a plain member, and discard the draft they can no
   * longer post: a moderator attaches by their role, so one no moderator
   * had let attach can attach no more. Refuses a user whose row does not
   * hold the role.
   */
  static async removeModerator(username: string): Promise<void> {
    const { user, member } = await requireBoardUser(username);
    if (!holdsModeratorRole(member)) {
      refuse(NOT_MODERATOR_MESSAGE);
    }

    await BoardMemberRepository.setRole(user.id, 'MEMBER');
    await BoardAttachmentService.discardIfHolderCannotAttach(user.id);
  }

  /**
   * Remove a member from the board: they can still read it, they take no
   * part, and every message of theirs is hidden, so the files of their
   * attachments come off the CDN, and the draft they can no longer post is
   * discarded. Moderators only. Refuses the moderator themselves, an admin
   * and another moderator. A removed member can be removed again: the
   * removal is stamped anew, in this moderator's name, and all of the above
   * runs once more.
   */
  static async removeMember(
    viewer: BoardViewer,
    userId: string,
    now: Date = new Date()
  ): Promise<void> {
    assertModerator(viewer);

    if (userId === viewer.id) {
      refuse(SELF_MESSAGE);
    }

    const standing = await storedBoardStandingOf(userId);
    if (standing === null) {
      return refuse(MEMBER_GONE_MESSAGE, 'NOT_FOUND');
    }

    refuseByStanding('remove-member', standing);

    await BoardAttachmentFiles.memberRemoved(userId, () =>
      BoardModerationRepository.removeMember(userId, viewer.id, now)
    );
    await BoardAttachmentService.discardIfHolderCannotAttach(userId);
  }

  /**
   * Let a removed member back: their messages and topics show again, with
   * the files of their attachments back on the CDN first, and what their
   * row still holds decides again. Refuses a member who is not removed.
   */
  static async restoreMember(userId: string): Promise<void> {
    if (!isRemovedFromBoard(await BoardMemberRepository.findByUserId(userId))) {
      refuse(NOT_REMOVED_MESSAGE);
    }

    await BoardAttachmentFiles.memberLetBack(userId, () =>
      BoardModerationRepository.restoreMember(userId)
    );
  }
}
