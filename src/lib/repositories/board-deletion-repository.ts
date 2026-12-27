/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toRow } from '@fakefour/data-models';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { dataModel } from '@/lib/mongoose';
import type { DeletedBoardMedia } from '@/lib/types/domain/board-archive';

import { unlessListed } from './_internal/board-archived-picks';
import { placeOf, recountAround } from './_internal/board-counts';
import { notDescription } from './_internal/board-message-filter';
import { deleteRecords } from './_internal/delete-records';
import { isUnset } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { runTransaction } from './_internal/transaction';

import type { ClientSession } from 'mongoose';

/**
 * What the messages matched were posted with, read in the transaction that
 * deletes them: a member who posts there meanwhile writes the same topic or
 * message row, so the two conflict and no media is missed.
 */
const mediaIn = async (inside: object, session: ClientSession): Promise<DeletedBoardMedia> => {
  const messageIds = await dataModel('boardMessage').distinct('_id', inside).session(session);
  const posted = { messageId: { $in: messageIds } };
  // One at a time: a transaction's operations share one session.
  const attachments = await dataModel('boardAttachment').find(posted).session(session).lean();
  const pictures = await dataModel('boardPicture').find(posted).session(session).lean();

  return {
    attachments: attachments.map((stored) => toRow('boardAttachment', stored)),
    pictures: pictures.map((stored) => toRow('boardPicture', stored)),
  };
};

/**
 * Data-access layer for what an admin deletes from the message board for
 * good. Archiving is `BoardArchiveRepository`'s, and undone there; nothing
 * here can be. A topic and a message answer what they were posted with,
 * whose files are the caller's to delete, or `null` when there was none by
 * that id. Declared through `repository()` (ADR-0037), so every method's
 * failure leaves as a `DataError`.
 */
export const BoardDeletionRepository = repository({
  /** Delete a topic with every message in it, whether archived or not. */
  deleteTopic: async (id: string): Promise<DeletedBoardMedia | null> =>
    runTransaction(async (session) => {
      const media = await mediaIn({ topicId: id }, session);

      return (await deleteRecords('boardTopic', { _id: id }, session)) === 0 ? null : media;
    }),

  /**
   * Delete a message with its replies, whether archived or not. A topic's
   * description is deleted with its topic, and is none of these.
   */
  deleteMessage: async (id: string): Promise<DeletedBoardMedia | null> =>
    runTransaction(async (session) => {
      const itself = { _id: id, ...notDescription };
      if ((await dataModel('boardMessage').countDocuments(itself).session(session)) === 0) {
        return null;
      }

      const place = await placeOf(id, session);
      const media = await mediaIn({ $or: [itself, { parentId: id }] }, session);
      await deleteRecords('boardMessage', { parentId: id }, session);
      await deleteRecords('boardMessage', itself, session);
      await recountAround(place, session);
      return media;
    }),

  /**
   * Delete a tag or a category: the tag comes off every topic, and the
   * category's topics move to General. It stays listed as deleted, so no new
   * topic uses it and it cannot be restored. Answers `false` for one deleted
   * already. Which one may be deleted is the caller's to say.
   */
  deletePick: async (
    { kind, value }: BoardTopicPick,
    deletedBy: string,
    deletedAt: Date
  ): Promise<boolean> =>
    unlessListed(() =>
      runTransaction(async (session) => {
        const stamp = { archivedAt: deletedAt, archivedBy: deletedBy, deletedAt };
        await dataModel('boardArchivedPick')
          .updateOne({ kind, value, ...isUnset('deletedAt') }, { $set: stamp }, { upsert: true })
          .session(session);
        const topics = dataModel('boardTopic');
        await (kind === 'tag'
          ? topics.updateMany({ tags: value }, { $pull: { tags: value } }).session(session)
          : topics
              .updateMany({ category: value }, { $set: { category: 'GENERAL' } })
              .session(session));
      })
    ),
});
