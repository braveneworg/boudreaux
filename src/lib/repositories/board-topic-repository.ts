/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataModel } from '@/lib/mongoose';
import type {
  BoardTopicRecord,
  BoardTopicRunQuery,
  BoardTopicWithCreatorRecord,
  CreateBoardTopicData,
} from '@/lib/types/domain/board-records';

import { claimWritingMember } from './_internal/board-member-claim';
import { authorsById, requireAuthor } from './_internal/board-rows';
import {
  boardTopicAbout,
  boardTopicFilter,
  boardTopicMatching,
} from './_internal/board-topic-filter';
import { allOf } from './_internal/filter-kit';
import { joinRows } from './_internal/join-rows';
import { runQuery } from './_internal/map-mongo-error';
import { readFullPage } from './_internal/read-full-page';
import { toRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _TopicDrift = AssertExact<BoardTopicRecord, Row<'boardTopic'>>;
const _topicDrift: _TopicDrift = true;

/** The clauses of a topic list: what it shows, and what a search of it finds. */
const listedClauses = async (search = ''): Promise<object[]> => [
  boardTopicFilter.listed,
  ...(search.trim() === '' ? [] : [await boardTopicMatching(search)]),
];

/** Stored topics, each with its creator. One whose creator is not stored is left out. */
const withCreators = async (stored: object[]): Promise<BoardTopicWithCreatorRecord[]> => {
  const topics = stored.map((topic) => toRow('boardTopic', topic));
  const creators = await authorsById(topics.map(({ creatorId }) => creatorId));
  return joinRows(
    topics,
    creators,
    ({ creatorId }) => creatorId,
    (topic, creator) => ({ ...topic, creator })
  );
};

/**
 * Data-access layer for the `BoardTopic` model (ADR-0032). Every list read
 * applies `boardTopicFilter.listed`, so a topic whose creator was removed from
 * the board, and that nobody else posted in, is never shown.
 */
export class BoardTopicRepository {
  /**
   * Store a topic, and answer it with its creator. The transaction claims
   * the creator's member row first, so it and a removal of the creator run
   * in turn: the topic is refused, or marked with the rest of theirs.
   *
   * @throws DataError `UNKNOWN` when the creator is not stored.
   *   `INVALID_INPUT`, in words written for them, when the creator was
   *   removed from the board.
   */
  static async create(data: CreateBoardTopicData): Promise<BoardTopicWithCreatorRecord> {
    return runTransaction(async (session) => {
      await claimWritingMember(data.creatorId, session);
      const creator = await requireAuthor(data.creatorId, session);
      const [created] = await dataModel('boardTopic').create([data], { session });
      return { ...toRow('boardTopic', created.toObject()), creator };
    });
  }

  /** How many topics were ever started: where the next one's accent comes from. */
  static async count(): Promise<number> {
    return runQuery(async () => dataModel('boardTopic').countDocuments());
  }

  /** How many topics a member started since a moment: the daily limit. */
  static async countByCreatorSince(creatorId: string, since: Date): Promise<number> {
    return runQuery(async () =>
      dataModel('boardTopic').countDocuments({ creatorId, createdAt: { $gte: since } })
    );
  }

  /** Find a topic the list shows, with its creator. Returns `null` otherwise. */
  static async findListedById(id: string): Promise<BoardTopicWithCreatorRecord | null> {
    return runQuery(async () => {
      const [topic] = await withCreators(
        await dataModel('boardTopic')
          .find({ _id: id, ...boardTopicFilter.listed })
          .lean()
      );
      return topic ?? null;
    });
  }

  /**
   * A run of listed topics in the order they were started. The id breaks a
   * tie, so the order never changes between pages.
   */
  static async findRun({
    newestFirst,
    skip,
    take,
    search,
    excludeIds = [],
  }: BoardTopicRunQuery): Promise<BoardTopicWithCreatorRecord[]> {
    const direction = newestFirst ? -1 : 1;

    return runQuery(async () => {
      const filter = allOf(
        ...(await listedClauses(search)),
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
        withCreators
      );
    });
  }

  /**
   * The ids of the topics a term is about, by title, tag or category: where
   * the message search also looks. Every such topic, in no order.
   */
  static async findIdsAbout(term: string): Promise<string[]> {
    const about = boardTopicAbout(term);
    if (about === null) {
      return [];
    }

    return runQuery(async () => {
      const topics = await dataModel('boardTopic').find(about, { _id: 1 }).lean();

      return topics.map(({ _id }) => String(_id));
    });
  }

  /** The named topics the list shows, in no promised order: the trending ones. */
  static async findListedByIds(
    ids: string[],
    search?: string
  ): Promise<BoardTopicWithCreatorRecord[]> {
    if (ids.length === 0) {
      return [];
    }

    return runQuery(async () => {
      const filter = { _id: { $in: ids }, ...allOf(...(await listedClauses(search))) };
      return withCreators(await dataModel('boardTopic').find(filter).lean());
    });
  }
}
