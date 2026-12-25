/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toBoardMessageInTopicView, toBoardMessageView } from '@/lib/board/board-views';
import { BOARD_HELD_LIMIT } from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { canSeeBoardMessage } from '@/lib/repositories/board-message-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import type {
  BoardMessageInTopicView,
  BoardMessageView,
  BoardViewer,
} from '@/lib/types/domain/board';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { isAdminRole } from '@/lib/utils/roles';

import {
  boardAttachmentOf,
  discardBoardAttachment,
  withBoardAttachmentPublished,
  withdrawBoardAttachmentsOf,
} from './board-attachment-moderation';
import { BoardAttachmentService } from './board-attachment-service';
import { boardAttachmentViewOf, boardAttachmentViewsFor } from './board-attachment-views';
import { assertModerator, BoardRuleError } from './board-rules';

const DECIDED_MESSAGE = 'That message is not awaiting approval any more.';
const SELF_MESSAGE = 'You can’t remove yourself from the board.';
const MEMBER_GONE_MESSAGE = 'That member is no longer here.';
const ADMIN_MESSAGE = 'An admin can’t be removed from the board.';
const MODERATOR_MESSAGE =
  'A moderator can’t be removed from the board. An admin has to take the role away first.';

/**
 * What a moderator does on the board (ADR-0032): reads the messages awaiting
 * approval, approves or removes each, and removes a member from the board.
 * Every method refuses anyone who is not a moderator, whatever the caller
 * already checked. Messages here are written for the moderator and shown as
 * is.
 */
export class BoardModerationService {
  /** The messages awaiting approval, the longest wait first. */
  static async held(viewer: BoardViewer): Promise<BoardMessageInTopicView[]> {
    assertModerator(viewer);

    const messages = await BoardModerationRepository.findHeld(BOARD_HELD_LIMIT);

    const attachments = await boardAttachmentViewsFor(messages);

    return messages.map((message) =>
      toBoardMessageInTopicView(message, 0, attachments.get(message.id) ?? null)
    );
  }

  /**
   * Approve a held message, which makes it public, or remove it, which
   * leaves it to its author alone. Refuses a message another moderator
   * already decided.
   *
   * An approved message's attachment is on the CDN before the approval is
   * written, and comes off again if the message did not become public. A
   * removed message's attachment is deleted.
   */
  static async decide(
    viewer: BoardViewer,
    messageId: string,
    status: 'APPROVED' | 'REMOVED',
    now: Date = new Date()
  ): Promise<BoardMessageView> {
    assertModerator(viewer);

    const attachment = await boardAttachmentOf(messageId);
    const write = (): Promise<BoardMessageWithAuthorRecord | null> =>
      BoardModerationRepository.decide(messageId, {
        status,
        decidedBy: viewer.id,
        decidedAt: now,
      });
    const message =
      status === 'APPROVED' ? await withBoardAttachmentPublished(attachment, write) : await write();
    if (message === null) {
      throw new BoardRuleError('NOT_FOUND', DECIDED_MESSAGE);
    }

    if (status === 'REMOVED' && attachment !== null) {
      await discardBoardAttachment(attachment);

      return toBoardMessageView(message, 0, null);
    }

    return toBoardMessageView(
      message,
      0,
      attachment === null
        ? null
        : boardAttachmentViewOf(attachment, canSeeBoardMessage(message, null))
    );
  }

  /**
   * Remove a member from the board: they can still read it, they take no
   * part, and every message of theirs is hidden, so the files of their
   * attachments come off the CDN, and the draft they can no longer post is
   * discarded. Refuses the moderator themselves, an admin and another
   * moderator. Removing a member who is already removed changes nothing,
   * whatever else their account and row say: removed outranks the rest.
   */
  static async kick(viewer: BoardViewer, userId: string, now: Date = new Date()): Promise<void> {
    assertModerator(viewer);

    if (userId === viewer.id) {
      throw new BoardRuleError('INVALID_INPUT', SELF_MESSAGE);
    }

    const [target, row] = await Promise.all([
      UserRepository.findById(userId),
      BoardMemberRepository.findByUserId(userId),
    ]);
    if (target === null) {
      throw new BoardRuleError('NOT_FOUND', MEMBER_GONE_MESSAGE);
    }

    const isRemoved = row !== null && row.removedAt !== null;
    if (!isRemoved && isAdminRole(target.role)) {
      throw new BoardRuleError('INVALID_INPUT', ADMIN_MESSAGE);
    }

    if (!isRemoved && row?.role === 'MODERATOR') {
      throw new BoardRuleError('INVALID_INPUT', MODERATOR_MESSAGE);
    }

    await BoardModerationRepository.removeMember(userId, viewer.id, now);
    await withdrawBoardAttachmentsOf(userId);
    await BoardAttachmentService.discardIfHolderCannotAttach(userId);
  }
}
