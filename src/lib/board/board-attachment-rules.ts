/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentKindForType, attachmentUploadLimitBytes } from '@fakefour/job-contract';

import { BOARD_ATTACHMENT_TYPE_MESSAGE } from '@/lib/constants/board-attachments';
import type { BoardAttachmentKind } from '@/lib/constants/board-attachments';
import { attachmentLimitMessage } from '@/lib/constants/submissions';

/**
 * Which files a board message can carry (ADR-0034), as the server holds it
 * and the composer says it before anything is uploaded. Pure, and free of
 * `server-only` modules: both sides import it.
 */

/**
 * The kind an upload of this type and size is accepted as, or the rule it
 * breaks, written for the member: a type that is neither video nor audio,
 * or a size past its kind's limit.
 *
 * @param contentType - The type the upload is sent as.
 * @param bytes - Its size.
 */
export const boardAttachmentKindOrRefusal = (
  contentType: string,
  bytes: number
): { kind: BoardAttachmentKind } | { refusal: string } => {
  const kind = attachmentKindForType(contentType);
  if (kind === null || kind === 'IMAGE') {
    return { refusal: BOARD_ATTACHMENT_TYPE_MESSAGE };
  }

  return bytes > attachmentUploadLimitBytes(kind)
    ? { refusal: attachmentLimitMessage(kind) }
    : { kind };
};
