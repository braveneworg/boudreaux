/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { attachmentCopyPrefix, publishedAttachmentKey } from '@fakefour/job-contract';

import type { ToolDatabase } from '../../database/open-database';
import type { ClearedFiles } from './cleared-files';

/** What the re-encoder writes for a picture and for a video. */
const COPY_NAMES = ['copy.jpg', 'copy.mp4', 'card.webp', 'poster.jpg'];

/** What a file the bots uploaded is kept under: the upload, and the copies made of it. */
export interface BotFile {
  /** The message it was posted with, or null when it never was. */
  messageId: string | null;
  uploadKey: string;
  copyKeys: string[];
}

/** Reads every file the bots uploaded: pictures, clips, and what waits for a message. */
export const readBotFiles = async (
  database: ToolDatabase,
  botIds: readonly string[]
): Promise<BotFile[]> => {
  const own = { authorId: { $in: botIds } };
  const [pictures, attachments] = await Promise.all([
    database.find('boardPicture', own),
    database.find('boardAttachment', own),
  ]);
  return [...pictures.map((row) => ({ ...row, posterKey: null })), ...attachments].map(
    ({ id, authorId, messageId, uploadKey, copyKey, cardKey, posterKey }) => ({
      messageId: messageId ?? null,
      uploadKey,
      // A run that was interrupted may have copies the site never heard of.
      copyKeys: copyKey
        ? [copyKey, cardKey, posterKey].filter((key) => typeof key === 'string')
        : COPY_NAMES.map((name) => `${attachmentCopyPrefix(authorId, id)}${name}`),
    })
  );
};

/** Deletes files from both buckets: what was uploaded, its copies, and those the public saw. */
export const removeFiles = async (
  store: ClearedFiles,
  files: readonly BotFile[]
): Promise<void> => {
  const copyKeys = files.flatMap((file) => file.copyKeys);
  await store.remove('media', copyKeys.map(publishedAttachmentKey));
  await store.remove('uploads', [...files.map(({ uploadKey }) => uploadKey), ...copyKeys]);
};
