/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toRow } from '@fakefour/data-models';

import { BOARD_PICTURE_GONE_MESSAGE } from '@/lib/constants/board-pictures';
import { dataModel } from '@/lib/mongoose';
import type { BoardPictureRef } from '@/lib/types/domain/board-picture';
import type { BoardMessageRecord, CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';

import { boardDraftFilter } from './board-draft-filter';
import { boardPictureFilter } from './board-picture-filter';

import type { ClientSession } from 'mongoose';

const DRAFT_GONE_MESSAGE = 'That attachment is no longer waiting.';

/**
 * Make an author's draft the attachment of a message just stored, inside the
 * transaction that stored it. The write matches only a draft, by the one
 * definition of one (`boardDraftFilter`), so the caller need not have read
 * it, and throwing here stores neither.
 */
const postDraftWith = async (
  attachmentId: string,
  { id: messageId, authorId }: { id: string; authorId: string },
  session: ClientSession
): Promise<void> => {
  const { matchedCount } = await dataModel('boardAttachment')
    .updateOne({ ...boardDraftFilter.withId(attachmentId), authorId }, { $set: { messageId } })
    .session(session);
  if (matchedCount !== 1) {
    throw new DataError('NOT_FOUND', DRAFT_GONE_MESSAGE);
  }
};

/**
 * Make an author's pictures those of a message just stored, with what each
 * shows and plays, inside the transaction that stored it. Each write matches
 * only a picture of theirs that no message holds, so one posted twice at
 * once is posted once, and throwing here stores neither.
 */
const postPicturesWith = async (
  pictures: readonly BoardPictureRef[],
  { id: messageId, authorId }: { id: string; authorId: string },
  session: ClientSession
): Promise<void> => {
  for (const { pictureId, alt, songFileId } of pictures) {
    const { matchedCount } = await dataModel('boardPicture')
      .updateOne(
        { ...boardPictureFilter.waitingWithId(pictureId), authorId },
        { $set: { messageId, alt, songFileId } }
      )
      .session(session);
    if (matchedCount !== 1) {
      throw new DataError('NOT_FOUND', BOARD_PICTURE_GONE_MESSAGE);
    }
  }
};

/** What a message is stored with: its author's draft, and their pictures its body holds. */
interface BoardMessageMedia {
  attachmentId: string | null;
  pictures: readonly BoardPictureRef[];
}

/**
 * Store a message and give it its media, inside a transaction: a message in
 * a topic's list, or the description a topic is started with. The caller
 * claims the author and keeps the counts.
 *
 * @throws DataError `NOT_FOUND` when the draft or a picture is no longer
 *   waiting: already posted, removed, or not the author's.
 */
export const storeBoardMessage = async (
  data: CreateBoardMessageData & { isDescription?: boolean },
  { attachmentId, pictures }: BoardMessageMedia,
  session: ClientSession
): Promise<BoardMessageRecord> => {
  const [created] = await dataModel('boardMessage').create([data], { session });
  const message = toRow('boardMessage', created.toObject());
  if (attachmentId !== null) {
    await postDraftWith(attachmentId, message, session);
  }

  await postPicturesWith(pictures, message, session);

  return message;
};
