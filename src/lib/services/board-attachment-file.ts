/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardAttachmentPart } from '@/lib/board/board-paths';
import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';

import { boardAttachmentCdnUrl } from './board-attachment-views';
import { boardReaderOf } from './board-reader-views';

/**
 * Where one file of a posted attachment is, for one reader (ADR-0034): the
 * rule behind the board address a message that is not public plays from.
 *
 * Whoever may see the message may have its files. A public message's are on
 * the CDN; any other's are answered as a short-lived link to the private
 * copy. A draft has no message, so it has no readers.
 *
 * It is the attachment files module's (`BoardAttachmentFiles`): which
 * address is the CDN's is decided where a message's view decides it
 * (`boardAttachmentCdnUrl`).
 */

/** The file asked for and the message it was posted with, or `null` when either is missing. */
const postedFileOf = async (
  attachmentId: string,
  part: BoardAttachmentPart
): Promise<{ key: string; messageId: string } | null> => {
  const attachment = await BoardAttachmentRepository.findById(attachmentId);
  if (attachment === null || attachment.messageId === null) {
    return null;
  }

  const key = part === 'poster' ? attachment.posterKey : attachment.copyKey;

  return key === null ? null : { key, messageId: attachment.messageId };
};

/**
 * @param viewer - Who is asking; `null` for a guest.
 * @param part - The copy that plays, or a video's poster.
 * @returns The address to send the reader on to, or `null` when there is
 *   nothing for them: one answer for every reason, so an id reveals nothing.
 */
export const boardAttachmentFileUrl = async (
  viewer: BoardViewer | null,
  attachmentId: string,
  part: BoardAttachmentPart
): Promise<string | null> => {
  const file = await postedFileOf(attachmentId, part);
  const message = file === null ? null : await BoardMessageRepository.findById(file.messageId);
  if (file === null || message === null || !canSeeBoardMessage(message, boardReaderOf(viewer))) {
    return null;
  }

  return boardAttachmentCdnUrl(message, file.key) ?? attachmentStore.previewUrl(file.key);
};
