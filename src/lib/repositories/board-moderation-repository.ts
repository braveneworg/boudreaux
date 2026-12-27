/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { projectionOf, toPartialRow, toRow } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type {
  BoardMessageDecision,
  BoardMessageInTopicRecord,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';

import { recountAround, recountReplies, recountTopic } from './_internal/board-counts';
import { boardMessageFilter } from './_internal/board-message-filter';
import { boardOldestFirst, findMessagesInTopics, requireAuthor } from './_internal/board-rows';
import { isPresent, isUnset } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { runTransaction } from './_internal/transaction';

const PLACE_FIELDS = ['topicId', 'parentId'] as const;

/**
 * Rewrite every count a member's messages are part of: each topic and each
 * thread they wrote in. One short transaction per row, in turn, so a member
 * with a long history never holds one long transaction open, and running it
 * again after a failure only counts again.
 */
const recountForAuthor = async (authorId: string): Promise<void> => {
  const stored = await dataModel('boardMessage')
    .find({ authorId }, projectionOf(PLACE_FIELDS))
    .lean();
  const places = stored.map((message) => toPartialRow('boardMessage', message, PLACE_FIELDS));
  const topicIds = new Set(places.map(({ topicId }) => topicId));
  const parentIds = new Set(
    places.flatMap(({ parentId }) => (parentId === null ? [] : [parentId]))
  );

  for (const topicId of topicIds) {
    await runTransaction((session) => recountTopic(topicId, session));
  }
  for (const parentId of parentIds) {
    await runTransaction((session) => recountReplies(parentId, session));
  }
};

/**
 * Data-access layer for what a moderator does on the board (ADR-0032): the
 * queue of held messages, the decision on each, and removing a member from
 * the board or letting them back. Declared through `repository()`
 * (ADR-0037), so every method's failure leaves as a `DataError`.
 */
export const BoardModerationRepository = repository({
  /** The messages awaiting approval, the longest wait first, each with its topic's title. */
  findHeld: async (take: number): Promise<BoardMessageInTopicRecord[]> =>
    findMessagesInTopics(boardMessageFilter.held, boardOldestFirst, take),

  /** How many messages await approval. */
  countHeld: async (): Promise<number> =>
    dataModel('boardMessage').countDocuments(boardMessageFilter.held),

  /**
   * Write a moderator's decision onto a message that is still held, and
   * count it where it is now public. Returns `null` when the message is not
   * held any more: another moderator decided first or archived it, its author
   * was removed, or it does not exist.
   */
  decide: async (
    id: string,
    decision: BoardMessageDecision
  ): Promise<BoardMessageWithAuthorRecord | null> =>
    runTransaction(async (session) => {
      const { matchedCount } = await dataModel('boardMessage')
        .updateMany({ _id: id, ...boardMessageFilter.held }, { $set: decision })
        .session(session);
      if (matchedCount === 0) {
        return null;
      }

      const message = toRow(
        'boardMessage',
        await dataModel('boardMessage').findOne({ _id: id }).session(session).orFail().lean()
      );
      const author = await requireAuthor(message.authorId, session);
      if (message.status === 'APPROVED') {
        await recountAround(message, session);
      }

      return { ...message, author };
    }),

  /**
   * Remove a member from the board: one transaction stamps their member row,
   * hides every message of theirs not yet hidden, and marks the topics they
   * started. The counts are rewritten after it. Safe to run twice.
   */
  removeMember: async (userId: string, removedBy: string, at: Date): Promise<void> => {
    await runTransaction(async (session) => {
      await dataModel('boardMember')
        .updateOne({ userId }, { $set: { removedAt: at, removedBy } }, { upsert: true })
        .session(session);
      await dataModel('boardMessage')
        .updateMany({ authorId: userId, ...isUnset('hiddenAt') }, { $set: { hiddenAt: at } })
        .session(session);
      await dataModel('boardTopic')
        .updateMany({ creatorId: userId }, { $set: { creatorRemovedAt: at } })
        .session(session);
    });
    await recountForAuthor(userId);
  },

  /**
   * Let a removed member back: the reverse of
   * {@link BoardModerationRepository.removeMember}. A hidden stamp is only
   * ever written by a removal, so clearing every one of theirs shows exactly
   * what the removal hid.
   */
  restoreMember: async (userId: string): Promise<void> => {
    await runTransaction(async (session) => {
      await dataModel('boardMember')
        .updateOne({ userId }, { $set: { removedAt: null, removedBy: null } })
        .session(session);
      await dataModel('boardMessage')
        .updateMany({ authorId: userId, ...isPresent('hiddenAt') }, { $set: { hiddenAt: null } })
        .session(session);
      await dataModel('boardTopic')
        .updateMany({ creatorId: userId }, { $set: { creatorRemovedAt: null } })
        .session(session);
    });
    await recountForAuthor(userId);
  },
});
