/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardAttachmentFilePath } from '@/lib/board/board-paths';
import { attachmentStateOf } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { canSeeBoardMessage } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  BoardAttachmentRecord,
  BoardAttachmentView,
  BoardDraftAttachment,
} from '@/lib/types/domain/board-attachment';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import type { AttachmentProgress } from '@/lib/types/domain/submission-attachment';
import { attachmentProgressSchema } from '@/lib/validation/submission-attachment-schema';

/**
 * A board attachment as one reader is shown it (ADR-0034). The files of a
 * public message are on the CDN. Anything else plays from a board address
 * that answers its message's readers only, so no private key and no signed
 * link is ever part of what the board sends.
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
 * An attachment as its message shows it, or `null` when it has no
 * re-encoded copy to play.
 *
 * @param isPublic - Whether anyone may see its message: its files are then on the CDN.
 */
export const boardAttachmentViewOf = (
  { id, kind, copyKey, posterKey, durationSeconds }: BoardAttachmentRecord,
  isPublic: boolean
): BoardAttachmentView | null => {
  if (copyKey === null) {
    return null;
  }

  const poster = isPublic && posterKey !== null ? attachmentStore.publicUrl(posterKey) : null;

  return {
    id,
    kind,
    url: isPublic ? attachmentStore.publicUrl(copyKey) : boardAttachmentFilePath(id, 'copy'),
    posterUrl: posterKey === null ? null : (poster ?? boardAttachmentFilePath(id, 'poster')),
    durationSeconds,
  };
};

/**
 * The attachment each of these messages was posted with, by message id. Only
 * a message that starts a thread can carry one, so a list of replies costs
 * no read.
 */
export const boardAttachmentViewsFor = async (
  messages: BoardMessageWithAuthorRecord[]
): Promise<Map<string, BoardAttachmentView>> => {
  const starters = new Map(
    messages.filter(({ parentId }) => parentId === null).map((message) => [message.id, message])
  );
  const attachments = await BoardAttachmentRepository.findByMessageIds([...starters.keys()]);

  return new Map(
    attachments.flatMap((attachment): Array<[string, BoardAttachmentView]> => {
      const message = starters.get(attachment.messageId ?? '');
      const view =
        message === undefined
          ? null
          : boardAttachmentViewOf(attachment, canSeeBoardMessage(message, null));

      return message === undefined || view === null ? [] : [[message.id, view]];
    })
  );
};
