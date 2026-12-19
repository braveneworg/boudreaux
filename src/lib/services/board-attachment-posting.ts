/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentFileKeys, attachmentStateOf } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import type {
  BoardMessageWithAuthorRecord,
  CreateBoardMessageData,
} from '@/lib/types/domain/board-records';
import { loggers } from '@/lib/utils/logger';

import { BoardRuleError } from './board-rules';

/**
 * Posting a message with the draft its author attached (ADR-0034): which
 * draft may be posted, and the order its files and its message are written
 * in.
 */

const logger = loggers.board;

export const MAY_NOT_ATTACH_MESSAGE = 'A moderator has to let you attach video and audio first.';
const NOT_ON_REPLY_MESSAGE = 'A reply can’t carry an attachment. Start a new message in the topic.';
const DRAFT_GONE_MESSAGE = 'That attachment is no longer waiting. Attach the file again.';
const PROCESSING_MESSAGE = 'Wait until the attachment has finished processing.';
const FAILED_MESSAGE = 'The attachment could not be processed. Remove it, then post.';

const refusal = (message: string): BoardRuleError => new BoardRuleError('INVALID_INPUT', message);

/**
 * The draft a member posts with a message: theirs, not yet posted, and
 * re-encoded. Only a message that starts a thread carries one.
 *
 * @throws BoardRuleError naming the broken rule.
 */
export const postableBoardDraft = async (
  { id: viewerId, attaches }: BoardViewer,
  attachmentId: string,
  parentId: string | null
): Promise<BoardAttachmentRecord> => {
  if (attaches === 'never') {
    throw refusal(MAY_NOT_ATTACH_MESSAGE);
  }

  if (parentId !== null) {
    throw refusal(NOT_ON_REPLY_MESSAGE);
  }

  const draft = await BoardAttachmentRepository.findById(attachmentId);
  if (!draft || draft.authorId !== viewerId || draft.messageId !== null) {
    throw new BoardRuleError('NOT_FOUND', DRAFT_GONE_MESSAGE);
  }

  const { state } = attachmentStateOf(draft);
  if (state !== 'ready') {
    throw refusal(state === 'processing' ? PROCESSING_MESSAGE : FAILED_MESSAGE);
  }

  return draft;
};

/**
 * Whether a message waits for a moderator: one with a link that no moderator
 * wrote, and one with an attachment whose author's attachments are held.
 */
export const isHeldBoardPost = (
  { isModerator, attaches }: BoardViewer,
  hasLink: boolean,
  hasAttachment: boolean
): boolean => (hasLink && !isModerator) || (hasAttachment && attaches === 'held');

/**
 * Store a message, and make a draft its attachment when it has one. A
 * message that is public at once has its files published first, so no
 * reader is ever sent an attachment that is not on the CDN yet; they are
 * taken back if the message could not be stored.
 */
export const storeBoardMessage = async (
  data: CreateBoardMessageData,
  draft: BoardAttachmentRecord | null
): Promise<BoardMessageWithAuthorRecord> => {
  if (draft === null) {
    return BoardMessageRepository.create(data);
  }

  const keys = attachmentFileKeys(draft);
  const isPublic = data.status === 'APPROVED';
  if (isPublic) {
    await attachmentStore.publish(keys);
  }

  try {
    return await BoardMessageRepository.create(data, draft.id);
  } catch (error) {
    if (isPublic) {
      await attachmentStore.unpublish(keys).catch((cleanupError: unknown) => {
        logger.error('[board] taking back an unposted attachment’s files failed', {
          error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
        });
      });
    }

    throw error;
  }
};
