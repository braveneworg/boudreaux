/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type { BoardMessageCursor } from '@/lib/types/domain/board';
import type { BoardPictureRef } from '@/lib/types/domain/board-picture';
import type {
  BoardMessageMatch,
  BoardMessagesFound,
  BoardMessageReader,
  BoardMessageWithAuthorRecord,
  BoardTopicActivity,
  CreateBoardMessageData,
} from '@/lib/types/domain/board-records';

import { countByTopic } from './_internal/board-activity';
import { recountAround } from './_internal/board-counts';
import { claimWritingMember } from './_internal/board-member-claim';
import {
  boardMessageFilter,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
} from './_internal/board-message-filter';
import { boardMessageSearchFilters } from './_internal/board-message-search-filter';
import { storeBoardMessage } from './_internal/board-message-store';
import { claimOpenPlace } from './_internal/board-place-claim';
import {
  boardNewestFirst,
  boardOldestFirst,
  findMessages,
  findMessagesInTopics,
  requireAuthor,
  withAuthors,
} from './_internal/board-rows';
import { allOf } from './_internal/filter-kit';
import { repository } from './_internal/repository';
import { storedIdOf } from './_internal/stored-ids';
import { runTransaction } from './_internal/transaction';

/** The first `take` messages a filter finds, newest first, and how many it finds in all. */
const countedRun = async (filter: object, take: number): Promise<BoardMessagesFound> => {
  const [total, rows] = await Promise.all([
    dataModel('boardMessage').countDocuments(filter),
    findMessagesInTopics(filter, boardNewestFirst, take),
  ]);

  return { total, rows };
};

/**
 * Data-access layer for the messages a reader loads and a member writes
 * (ADR-0032). Every read takes the reader and applies
 * `boardMessagesVisibleTo`, so no caller can forget who may see what. A
 * moderator's decisions live in `BoardModerationRepository`. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const BoardMessageRepository = repository({
  /**
   * Store a message. One that is public at once is counted on its topic, and
   * on the message it replies to, in the same transaction; writers racing on
   * one topic run again in turn. It claims its author's member row first, so
   * it and a removal of the author run in turn too, and then its topic and
   * the message it replies to, so it and the archiving of either do.
   *
   * @param attachmentId - The author's draft to post with it. The same
   *   transaction makes the draft the message's, so neither is stored
   *   without the other, and a draft posted twice at once is posted once.
   * @param pictures - The author's pictures its body holds, posted by the
   *   same rule.
   * @throws DataError `NOT_FOUND` when the draft or a picture is no longer
   *   waiting: already posted, removed, or not the author's; and when its topic or parent
   *   is not stored, or was archived. `UNKNOWN` when the author is not stored.
   *   `INVALID_INPUT`, in words written for them, when the author was
   *   removed from the board.
   */
  create: async (
    data: CreateBoardMessageData,
    attachmentId: string | null = null,
    pictures: readonly BoardPictureRef[] = []
  ): Promise<BoardMessageWithAuthorRecord> =>
    runTransaction(async (session) => {
      await claimWritingMember(data.authorId, session);
      const author = await requireAuthor(data.authorId, session);
      await claimOpenPlace(data, session);
      const message = await storeBoardMessage(data, { attachmentId, pictures }, session);
      if (message.status === 'APPROVED') {
        await recountAround(message, session);
      }

      return { ...message, author };
    }),

  /** Find a message in any state, with its author. Returns `null` when not found. */
  findById: async (id: string): Promise<BoardMessageWithAuthorRecord | null> => {
    const [message] = await withAuthors(await dataModel('boardMessage').find({ _id: id }).lean());
    return message ?? null;
  },

  /**
   * A page of the messages that start a thread in a topic, newest first:
   * the newest `take`, or the `take` before a cursor. It includes a message
   * the reader may not see when it holds public replies; the caller shows
   * that one as a placeholder (`canSeeBoardMessage`).
   */
  findPage: async (
    topicId: string,
    viewer: BoardMessageReader | null,
    take: number,
    before?: BoardMessageCursor
  ): Promise<BoardMessageWithAuthorRecord[]> => {
    const clauses = [
      boardThreadStartersFor(viewer),
      ...(before ? [boardMessagesBefore(before)] : []),
    ];

    return findMessages({ topicId, ...allOf(...clauses) }, boardNewestFirst, take);
  },

  /** The replies under one message, oldest first. */
  findReplies: async (
    parentId: string,
    viewer: BoardMessageReader | null,
    take: number
  ): Promise<BoardMessageWithAuthorRecord[]> =>
    findMessages({ parentId, ...boardMessagesVisibleTo(viewer) }, boardOldestFirst, take),

  /** How many messages a member wrote since a moment, in any state: the posting limit. */
  countByAuthorSince: async (authorId: string, since: Date): Promise<number> =>
    dataModel('boardMessage').countDocuments({ authorId, createdAt: { $gte: since } }),

  /**
   * The public messages that match, each with its topic's title, and how
   * many match in all. One member's are listed newest first. For words, the
   * messages found by what they say or who wrote them come first, newest
   * first, and the rest of the list is filled with those found only by the
   * topic they are in.
   */
  search: async (match: BoardMessageMatch, take: number): Promise<BoardMessagesFound> => {
    if ('authorId' in match) {
      return countedRun({ authorId: match.authorId, ...boardMessageFilter.listed }, take);
    }

    const { direct, byTopic, any } = boardMessageSearchFilters(match);
    const [total, rows] = await Promise.all([
      dataModel('boardMessage').countDocuments(any),
      findMessagesInTopics(direct, boardNewestFirst, take),
    ]);
    const room = take - rows.length;
    const filling =
      room > 0 && match.topicIds.length > 0
        ? await findMessagesInTopics(byTopic, boardNewestFirst, room)
        : [];

    return { total, rows: [...rows, ...filling] };
  },

  /** How many public messages were written in each topic since a moment. */
  countPublicByTopicSince: async (since: Date): Promise<BoardTopicActivity[]> =>
    countByTopic('boardMessage', { createdAt: { $gte: since }, ...boardMessageFilter.listed }),

  /**
   * Everyone who wrote a public message in a topic, the earliest to post
   * first. The id breaks a tie, so the order never changes between reads.
   */
  findParticipantIds: async (topicId: string): Promise<string[]> => {
    const groups = await dataModel('boardMessage').aggregate<{ _id: unknown }>([
      { $match: { topicId: storedIdOf('topicId', topicId), ...boardMessageFilter.listed } },
      { $group: { _id: '$authorId', firstAt: { $min: '$createdAt' } } },
      { $sort: { firstAt: 1, _id: 1 } },
    ]);
    return groups.map(({ _id }) => String(_id));
  },
});
