/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardMessageStatus } from '@/lib/constants/board';
import type { BoardViewer } from '@/lib/types/domain/board';
import { boardBodyPictures } from '@/lib/utils/board-body-pictures';

import { BoardAttachmentService } from './board-attachment-service';
import { assertAllowedLanguage, bodyWritings } from './board-language';
import { storedBoardBodyOf } from './board-message-body';
import { BoardPictureService } from './board-picture-service';
import { isBoardMessageHeld } from './board-rules';

import type { BoardBodyRules, StoredBoardBody } from './board-message-body';
import type { PostedMedia } from './board-message-media';

/** What a member wrote, as it arrives. */
interface BoardContentInput {
  bodyHtml: string;
  /** Their draft to post with it; `null` for none. */
  attachmentId: string | null;
  /** The message it answers; `null` for one that starts a thread, and for a description. */
  parentId: string | null;
}

/** What is stored of it: its words, whether it waits for a moderator, and its media. */
export interface BoardMessageContent {
  words: StoredBoardBody & { status: BoardMessageStatus };
  media: PostedMedia;
}

/**
 * What a member may post of what they wrote: in a topic, under a message, or
 * as the description of a topic they start. It is held for a moderator when
 * it carries a link and no moderator wrote it, and when it carries an
 * attachment or a picture whose author does not post media freely.
 *
 * It only reads. The write that stores the message claims the media.
 *
 * @param rules - What a body of its kind may be.
 * @throws BoardRuleError naming the broken rule; a BoardLanguageError when
 *   it is a word the language filter blocks.
 */
export const boardMessageContentOf = async (
  viewer: BoardViewer,
  { bodyHtml, attachmentId, parentId }: BoardContentInput,
  rules: BoardBodyRules
): Promise<BoardMessageContent> => {
  const attachment =
    attachmentId === null
      ? null
      : await BoardAttachmentService.postable(viewer, attachmentId, parentId);
  const pictures = await BoardPictureService.postable(viewer, boardBodyPictures(bodyHtml));
  const body = await storedBoardBodyOf(bodyHtml, pictures.length > 0, rules);
  await assertAllowedLanguage(
    bodyWritings(rules, {
      bodyHtml: body.bodyHtml,
      descriptions: pictures.map(({ alt }) => alt),
      fileName: attachment?.fileName ?? null,
    })
  );
  const hasMedia = attachment !== null || pictures.length > 0;
  const isHeld = isBoardMessageHeld(viewer, body.hasLink, hasMedia);

  return {
    words: { ...body, status: isHeld ? 'HELD' : 'APPROVED' },
    media: { attachment, pictures },
  };
};
