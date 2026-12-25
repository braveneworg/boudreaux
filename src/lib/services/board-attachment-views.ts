/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardAttachmentFilePath } from '@/lib/board/board-paths';
import type { BoardAttachmentPart } from '@/lib/board/board-paths';
import { isBoardMessagePublic } from '@/lib/board/board-see-message';
import type { BoardMessageStanding } from '@/lib/board/board-see-message';
import { attachmentStateOf } from '@/lib/community/attachment-state';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  AttachmentProgress,
  BoardAttachmentRecord,
  BoardAttachmentView,
  BoardDraftAttachment,
} from '@/lib/types/domain/board-attachment';
import { attachmentProgressSchema } from '@/lib/validation/board-attachment-schema';

/**
 * A board attachment as one reader is shown it (ADR-0034). The files of a
 * public message are on the CDN. Anything else plays from a board address
 * that answers its message's readers only, so no private key and no signed
 * link is ever part of what the board sends.
 *
 * What a message shows of its attachment is the attachment files module's,
 * behind its interface (`BoardAttachmentFiles`): nothing outside the module
 * imports it from here. A draft's view is the draft module's.
 */

const progressOf = (
  stored: BoardAttachmentRecord['reencodeProgress']
): AttachmentProgress | null => {
  const parsed = attachmentProgressSchema.safeParse(stored);

  return parsed.success ? parsed.data : null;
};

/** A draft as its author's composer shows it: where its re-encode stands, and why it failed. */
export const boardDraftViewOf = (attachment: BoardAttachmentRecord): BoardDraftAttachment => {
  const { id, kind, fileName, reencodeProgress } = attachment;
  const { state, error } = attachmentStateOf(attachment);

  return {
    id,
    kind,
    fileName,
    state,
    error,
    progress: state === 'processing' ? progressOf(reencodeProgress) : null,
  };
};

/**
 * The CDN address of one file of a posted attachment, or `null` while its
 * message is not public: the file is on the CDN only then (ADR-0034), and
 * otherwise plays from the board's own address. Nothing else sends a reader
 * of the board to the CDN: a message's view asks here, and so does the
 * board address (`boardAttachmentFileUrl`).
 */
export const boardAttachmentCdnUrl = (message: BoardMessageStanding, key: string): string | null =>
  isBoardMessagePublic(message) ? attachmentStore.publicUrl(key) : null;

/**
 * An attachment as its message shows it, or `null` when it has no
 * re-encoded copy to play.
 *
 * @param message - The message it was posted with, as stored now.
 */
export const boardAttachmentViewOf = (
  { id, kind, copyKey, posterKey, durationSeconds }: BoardAttachmentRecord,
  message: BoardMessageStanding
): BoardAttachmentView | null => {
  if (copyKey === null) {
    return null;
  }

  const addressOf = (key: string, part: BoardAttachmentPart): string =>
    boardAttachmentCdnUrl(message, key) ?? boardAttachmentFilePath(id, part);

  return {
    id,
    kind,
    url: addressOf(copyKey, 'copy'),
    posterUrl: posterKey === null ? null : addressOf(posterKey, 'poster'),
    durationSeconds,
  };
};
