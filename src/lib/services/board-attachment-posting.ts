/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import type {
  BoardMessageWithAuthorRecord,
  CreateBoardMessageData,
} from '@/lib/types/domain/board-records';

import { takeBackUnlessPublic } from './board-attachment-cleanup';

/**
 * Posting a message with the draft its author attached (ADR-0034): whether
 * the message is held, and the order its files and its message are written
 * in. Which draft may be posted is the draft module's to say
 * (`BoardAttachmentService.postable`).
 */

/**
 * Whether a message waits for a moderator: one with a link that no moderator
 * wrote, and one with an attachment whose author's attachments are held.
 */
export const isBoardMessageHeld = (
  { isModerator, attaches }: BoardViewer,
  hasLink: boolean,
  hasAttachment: boolean
): boolean => (hasLink && !isModerator) || (hasAttachment && attaches === 'held');

/**
 * Store a message, and make a draft its attachment when it has one. A
 * message that is public at once has its files published first, so no
 * reader is ever sent an attachment that is not on the CDN yet. They are
 * taken back if the message could not be stored, unless the draft is on a
 * public message all the same: of two requests that post one draft, the one
 * that lost must not take away what the other published.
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
      await takeBackUnlessPublic(draft.id, keys);
    }

    throw error;
  }
};
