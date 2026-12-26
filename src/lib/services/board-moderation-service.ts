/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toBoardMessageInTopicView, toBoardMessageView } from '@/lib/board/board-views';
import { BOARD_HELD_LIMIT } from '@/lib/constants/board';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import type {
  BoardMessageInTopicView,
  BoardMessageView,
  BoardViewer,
} from '@/lib/types/domain/board';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';

import { BoardAttachmentFiles } from './board-attachment-files';
import { boardMediaViewsFor } from './board-reader-views';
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

    const mediaOf = await boardMediaViewsFor(messages);

    return messages.map((message) => toBoardMessageInTopicView(message, 0, mediaOf(message.id)));
  }

  /**
   * Approve a held message, which makes it public, or remove it, which
   * leaves it to its author alone. Refuses a message another moderator
   * already decided.
   *
   * What the decision does to the message's attachment and pictures is
   * `BoardAttachmentFiles`'s: an approved message's are on the CDN before
   * the approval is written, and a removed message's are deleted.
   */
  static async decide(
    viewer: BoardViewer,
    messageId: string,
    status: 'APPROVED' | 'REMOVED',
    now: Date = new Date()
  ): Promise<BoardMessageView> {
    assertModerator(viewer);

    const write = (): Promise<BoardMessageWithAuthorRecord | null> =>
      BoardModerationRepository.decide(messageId, {
        status,
        decidedBy: viewer.id,
        decidedAt: now,
      });
    const { message, ...media } =
      status === 'APPROVED'
        ? await BoardAttachmentFiles.messageApproved(messageId, write)
        : await BoardAttachmentFiles.messageRemoved(messageId, write);
    if (message === null) {
      throw new BoardRuleError('NOT_FOUND', DECIDED_MESSAGE);
    }

    return toBoardMessageView(message, 0, media);
  }
}
