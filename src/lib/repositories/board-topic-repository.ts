/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { toRow, type Row } from '@fakefour/data-models';

import { toBoardCategory } from '@/lib/constants/board-categories';
import { dataModel } from '@/lib/mongoose';
import type { ArchivedBoardPicks } from '@/lib/types/domain/board-archive';
import type {
  BoardDescriptionWithTopicRecord,
  BoardMessageReader,
  BoardMessageWithAuthorRecord,
  BoardTopicPickQuery,
  BoardTopicRecord,
  BoardTopicRunQuery,
  BoardTopicWithCreatorRecord,
  CreateBoardTopicData,
  NewBoardDescription,
} from '@/lib/types/domain/board-records';

import { readArchivedPicks } from './_internal/board-archived-picks';
import { claimWritingMember } from './_internal/board-member-claim';
import { boardDescriptionFor } from './_internal/board-message-filter';
import { storeBoardMessage } from './_internal/board-message-store';
import { boardOldestFirst, findMessages, requireAuthor } from './_internal/board-rows';
import {
  boardTopicAbout,
  boardTopicFilter,
  boardTopicMatching,
} from './_internal/board-topic-filter';
import { boardPickOrder, boardTopicWith } from './_internal/board-topic-pick';
import { shownTopics } from './_internal/board-topic-rows';
import { allOf } from './_internal/filter-kit';
import { readFullPage } from './_internal/read-full-page';
import { repository } from './_internal/repository';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';
import type { ClientSession } from 'mongoose';

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _TopicDrift = AssertExact<BoardTopicRecord, Row<'boardTopic'>>;
const _topicDrift: _TopicDrift = true;

/** The clauses of a topic list: what it shows, and what a search of it finds. */
const listedClauses = async (
  search: string | undefined,
  archived: ArchivedBoardPicks
): Promise<object[]> => [
  boardTopicFilter.listed,
  ...(search?.trim() ? [await boardTopicMatching(search, archived)] : []),
];

/**
 * Store a topic inside a transaction, and answer it with its creator. It
 * claims the creator's member row first, so it and a removal of the creator
 * run in turn: the topic is refused, or marked with the rest of theirs.
 */
const storeTopic = async (
  data: CreateBoardTopicData,
  session: ClientSession
): Promise<BoardTopicWithCreatorRecord> => {
  await claimWritingMember(data.creatorId, session);
  const creator = await requireAuthor(data.creatorId, session);
  const [created] = await dataModel('boardTopic').create([data], { session });

  const topic = toRow('boardTopic', created.toObject());

  return { ...topic, category: toBoardCategory(topic.category), creator };
};

/**
 * Data-access layer for the `BoardTopic` model (ADR-0032). Every list read
 * applies `boardTopicFilter.listed`, so a topic whose creator was removed from
 * the board, and that nobody else posted in, is never shown. Declared
 * through `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const BoardTopicRepository = repository({
  /**
   * Store a topic with no description, and answer it with its creator.
   *
   * @throws DataError `UNKNOWN` when the creator is not stored.
   *   `INVALID_INPUT`, in words written for them, when the creator was
   *   removed from the board.
   */
  create: async (data: CreateBoardTopicData): Promise<BoardTopicWithCreatorRecord> =>
    runTransaction((session) => storeTopic(data, session)),

  /**
   * Store a topic and what its creator wrote about it, with the draft and
   * the pictures that go with it, in one transaction: none is stored without
   * the others. The description is a message of the topic (ADR-0039), and is
   * not one of those the topic counts.
   *
   * @returns The description as stored, with its topic.
   * @throws DataError as {@link BoardTopicRepository.create} does, and
   *   `NOT_FOUND` when the draft or a picture is no longer waiting.
   */
  createWithDescription: async (
    data: CreateBoardTopicData,
    { attachmentId, pictures, ...words }: NewBoardDescription
  ): Promise<BoardDescriptionWithTopicRecord> =>
    runTransaction(async (session) => {
      const topic = await storeTopic(data, session);
      const place = { topicId: topic.id, authorId: data.creatorId, parentId: null };
      const message = await storeBoardMessage(
        { ...place, ...words, isDescription: true },
        { attachmentId, pictures },
        session
      );

      return { ...message, author: topic.creator, topic };
    }),

  /**
   * What a topic's creator wrote about it, in the state the reader may see
   * it in. `null` when they may not see it, and for a topic without one or
   * with its description in plain text.
   */
  findDescription: async (
    topicId: string,
    viewer: BoardMessageReader | null
  ): Promise<BoardMessageWithAuthorRecord | null> => {
    const [description] = await findMessages(
      boardDescriptionFor(topicId, viewer),
      boardOldestFirst,
      1
    );
    return description ?? null;
  },

  /** How many topics were ever started: where the next one's accent comes from. */
  count: async (): Promise<number> => dataModel('boardTopic').countDocuments(),

  /** How many topics a member started since a moment: the daily limit. */
  countByCreatorSince: async (creatorId: string, since: Date): Promise<number> =>
    dataModel('boardTopic').countDocuments({ creatorId, createdAt: { $gte: since } }),

  /** Find a topic the list shows, with its creator. Returns `null` otherwise. */
  findListedById: async (id: string): Promise<BoardTopicWithCreatorRecord | null> => {
    const [topic] = await shownTopics(await readArchivedPicks())(
      await dataModel('boardTopic')
        .find({ _id: id, ...boardTopicFilter.listed })
        .lean()
    );
    return topic ?? null;
  },

  /**
   * A run of listed topics in the order they were started. The id breaks a
   * tie, so the order never changes between pages.
   */
  findRun: async ({
    newestFirst,
    skip,
    take,
    search,
    excludeIds = [],
  }: BoardTopicRunQuery): Promise<BoardTopicWithCreatorRecord[]> => {
    const archived = await readArchivedPicks();
    const direction = newestFirst ? -1 : 1;
    const filter = allOf(
      ...(await listedClauses(search, archived)),
      ...(excludeIds.length === 0 ? [] : [{ _id: { $nin: excludeIds } }])
    );

    return readFullPage(
      { skip, take },
      async (from, limit) =>
        dataModel('boardTopic')
          .find(filter)
          .sort({ createdAt: direction, _id: direction })
          .skip(from)
          .limit(limit)
          .lean(),
      shownTopics(archived)
    );
  },

  /**
   * A page of the listed topics with a tag, or in a category, in the order
   * `boardPickOrder` gives. The filter goes into an aggregate pipeline, which the
   * schema does not cast: each clause of it holds values as they are stored.
   */
  findPicked: async ({
    pick,
    skip,
    take,
    search,
  }: BoardTopicPickQuery): Promise<BoardTopicWithCreatorRecord[]> => {
    const archived = await readArchivedPicks();
    const filter = allOf(
      boardTopicWith(pick, archived),
      ...(await listedClauses(search, archived))
    );

    return readFullPage(
      { skip, take },
      async (from, limit) =>
        dataModel('boardTopic').aggregate<object>([
          { $match: filter },
          ...boardPickOrder(pick, archived),
          { $skip: from },
          { $limit: limit },
        ]),
      shownTopics(archived)
    );
  },

  /**
   * The ids of the topics a term is about, by title, tag or category: where
   * the message search also looks. Every such topic, in no order.
   */
  findIdsAbout: async (term: string): Promise<string[]> => {
    const about = boardTopicAbout(term, await readArchivedPicks());
    if (about === null) {
      return [];
    }

    const topics = await dataModel('boardTopic').find(about, { _id: 1 }).lean();

    return topics.map(({ _id }) => String(_id));
  },

  /** The named topics the list shows, in no promised order: the trending ones. */
  findListedByIds: async (
    ids: string[],
    search?: string
  ): Promise<BoardTopicWithCreatorRecord[]> => {
    if (ids.length === 0) {
      return [];
    }

    const archived = await readArchivedPicks();
    const filter = { _id: { $in: ids }, ...allOf(...(await listedClauses(search, archived))) };
    return shownTopics(archived)(await dataModel('boardTopic').find(filter).lean());
  },
});
