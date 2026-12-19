/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentStateOf } from '@/lib/community/attachment-state';
import type {
  BoardAttachmentProgress,
  BoardAttachmentRecord,
  BoardDraftAttachment,
} from '@/lib/types/domain/board-attachment';
import { attachmentProgressSchema } from '@/lib/validation/submission-attachment-schema';

/** A board attachment as one reader is shown it (ADR-0034). */

const progressOf = (
  stored: BoardAttachmentRecord['reencodeProgress']
): BoardAttachmentProgress | null => {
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
