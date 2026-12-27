/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import type { ToolDatabase } from '../../database/open-database';

/** Sets when things on the board happened. */
export interface BoardDates {
  /** Dates a topic and the description it opened with. */
  topic: (topicId: string, at: Date) => Promise<void>;
  /**
   * Dates what was just posted: the newest message of an author in a topic,
   * or in a thread there, and the files it was posted with.
   *
   * @returns The message's id.
   * @throws When none was stored since `since`: the post did not arrive.
   */
  posted: (post: JustPosted, at: Date) => Promise<string>;
  /** Dates a moderator's decision on a message. */
  decision: (messageId: string, at: Date) => Promise<void>;
  votes: (cast: ReadonlyArray<{ messageId: string; userId: string; at: Date }>) => Promise<void>;
  /**
   * Leaves no trace of the day of the run: what a later vote, reply or role
   * stamped with it gets the date of the row it belongs to.
   */
  settle: (userIds: readonly string[]) => Promise<void>;
}

export interface JustPosted {
  authorId: string;
  topicId: string;
  /** The message it answers, or null when it starts a thread. */
  parentId: string | null;
  since: Date;
}

const idOf = (id: string): Types.ObjectId => new Types.ObjectId(id);

/**
 * The dates of the board, on an open database. They are written through the
 * driver: Mongoose keeps a stored `createdAt` as it is, and stamps
 * `updatedAt` with the present.
 */
export const boardDates = async (database: ToolDatabase): Promise<BoardDates> => {
  const { db } = await database.connection();
  if (!db) throw new Error('The database is not open');
  const messages = db.collection('boardMessages');

  return {
    topic: async (topicId, at) => {
      const dated = { $set: { createdAt: at, updatedAt: at } };
      const { matchedCount } = await db
        .collection('boardTopics')
        .updateOne({ _id: idOf(topicId) }, dated);
      if (matchedCount === 0) throw new Error(`No topic ${topicId} to date`);
      await messages.updateOne({ topicId: idOf(topicId), isDescription: true }, dated);
    },
    posted: async ({ authorId, topicId, parentId, since }, at) => {
      const stored = await messages.findOneAndUpdate(
        {
          authorId: idOf(authorId),
          topicId: idOf(topicId),
          parentId: parentId === null ? null : idOf(parentId),
          createdAt: { $gte: since },
        },
        { $set: { createdAt: at, updatedAt: at } },
        { sort: { _id: -1 }, projection: { _id: 1 } }
      );
      if (!stored) throw new Error('The post was not stored');
      const files = { messageId: stored._id };
      await db.collection('boardPictures').updateMany(files, { $set: { createdAt: at } });
      await db.collection('boardAttachments').updateMany(files, { $set: { createdAt: at } });
      return stored._id.toHexString();
    },
    decision: async (messageId, at) => {
      await messages.updateOne(
        { _id: idOf(messageId) },
        { $set: { decidedAt: at, updatedAt: at } }
      );
    },
    votes: async (cast) => {
      if (cast.length === 0) return;
      await db.collection('boardVotes').bulkWrite(
        cast.map(({ messageId, userId, at }) => ({
          updateOne: {
            filter: { messageId: idOf(messageId), userId: idOf(userId) },
            update: { $set: { createdAt: at } },
          },
        }))
      );
    },
    settle: async (userIds) => {
      const own = { $in: userIds.map(idOf) };
      const asCreated = [{ $set: { updatedAt: '$createdAt' } }];
      await db.collection('boardTopics').updateMany({ creatorId: own }, asCreated);
      await messages.updateMany({ authorId: own }, [
        { $set: { updatedAt: { $max: ['$createdAt', '$decidedAt'] } } },
      ]);
      await db.collection('users').updateMany({ _id: own }, asCreated);
      const accounts = await db
        .collection('users')
        .find({ _id: own }, { projection: { createdAt: 1 } })
        .toArray();
      for (const { _id, createdAt } of accounts) {
        await db
          .collection('users')
          .updateOne(
            { _id, uploadAgreementAt: { $type: 'date' } },
            { $set: { uploadAgreementAt: createdAt } }
          );
        const standing = db.collection('boardMembers');
        await standing.updateOne({ userId: _id }, { $set: { createdAt, updatedAt: createdAt } });
        await standing.updateOne(
          { userId: _id, attachAllowedAt: { $type: 'date' } },
          { $set: { attachAllowedAt: createdAt } }
        );
        await standing.updateOne(
          { userId: _id, attachExemptAt: { $type: 'date' } },
          { $set: { attachExemptAt: createdAt } }
        );
      }
    },
  };
};
