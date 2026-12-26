/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardPicturePart } from '@/lib/board/board-paths';
import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardPictureRepository } from '@/lib/repositories/board-picture-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardPictureRecord } from '@/lib/types/domain/board-picture';

import { boardAttachmentCdnUrl } from './board-attachment-views';
import { boardReaderOf } from './board-reader-views';

/** The key of one of a picture's files; its full copy when it has no card, or `null`. */
const keyOf = ({ copyKey, cardKey }: BoardPictureRecord, part: BoardPicturePart): string | null =>
  part === 'card' ? (cardKey ?? copyKey) : copyKey;

/** The address of a file of a message's picture, for whoever may see the message. */
const urlInMessage = async (
  viewer: BoardViewer | null,
  messageId: string,
  key: string
): Promise<string | null> => {
  const message = await BoardMessageRepository.findById(messageId);
  if (message === null || !canSeeBoardMessage(message, boardReaderOf(viewer))) {
    return null;
  }

  return boardAttachmentCdnUrl(message, key) ?? attachmentStore.previewUrl(key);
};

/**
 * Where one file of a picture is, for one reader (ADR-0039). Whoever may see
 * its message may have it: from the CDN for a public message, and otherwise
 * as a short-lived link to the private copy. One its author has not posted
 * answers its author alone, whose editor shows it.
 *
 * @param viewer - Who is asking; `null` for a guest.
 * @returns The address to send the reader on to, or `null` when there is
 *   nothing for them: one answer for every reason, so an id reveals nothing.
 */
export const boardPictureFileUrl = async (
  viewer: BoardViewer | null,
  pictureId: string,
  part: BoardPicturePart
): Promise<string | null> => {
  const picture = await BoardPictureRepository.findById(pictureId);
  const key = picture === null ? null : keyOf(picture, part);
  if (picture === null || key === null) {
    return null;
  }

  if (picture.messageId !== null) {
    return urlInMessage(viewer, picture.messageId, key);
  }

  return viewer?.id === picture.authorId ? attachmentStore.previewUrl(key) : null;
};
