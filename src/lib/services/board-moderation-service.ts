/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toBoardMessageInTopicView, toBoardMessageView } from '@/lib/board/board-views';
import { BOARD_HELD_LIMIT } from '@/lib/constants/board';
import { canSeeBoardMessage } from '@/lib/repositories/board-message-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type {
  BoardMessageInTopicView,
  BoardMessageView,
  BoardViewer,
} from '@/lib/types/domain/board';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';

import {
  boardAttachmentOf,
  discardBoardAttachment,
  withBoardAttachmentPublished,
} from './board-attachment-moderation';
import { boardAttachmentViewOf, boardAttachmentViewsFor } from './board-attachment-views';
import { assertModerator, BoardRuleError } from './board-rules';

const DECIDED_MESSAGE = 'That message is not awaiting approval any more.';

/**
 * What a moderator does to the messages on the board (ADR-0032): reads the
 * ones awaiting approval, and approves or removes each. Removing a member
 * is a change to their standing, which `BoardStandingService` makes. Every
 * method refuses anyone who is not a moderator, whatever the caller already
 * checked. Messages here are written for the moderator and shown as is.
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
}
