/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentKindForType, attachmentUploadLimitBytes } from '@fakefour/job-contract';

import {
  BOARD_PICTURE_SIZE_MESSAGE,
  BOARD_PICTURE_TYPE_MESSAGE,
} from '@/lib/constants/board-pictures';

/**
 * Which files can be a picture on the board (ADR-0039), as the server holds
 * it and the picture dialog says it before anything is uploaded. Pure, and
 * free of `server-only` modules: both sides import it.
 *
 * @param contentType - The type the upload is sent as.
 * @param bytes - Its size.
 * @returns The rule the upload breaks, written for the member, or `null`.
 */
export const boardPictureRefusal = (contentType: string, bytes: number): string | null => {
  if (attachmentKindForType(contentType) !== 'IMAGE') {
    return BOARD_PICTURE_TYPE_MESSAGE;
  }

  return bytes > attachmentUploadLimitBytes('IMAGE') ? BOARD_PICTURE_SIZE_MESSAGE : null;
};
