/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import type {
  BoardTopicRunQuery,
  BoardTopicWithCreatorRecord,
  CreateBoardTopicData,
} from '@/lib/types/domain/board-records';

import { boardAuthorSelect } from './_internal/board-shapes';
import { boardTopicMatching, boardTopicWhere } from './_internal/board-where';

import type { AssertExact } from './_internal/drift';
import type { Prisma } from '@prisma/client';

const creatorInclude = {
  creator: { select: boardAuthorSelect },
} as const satisfies Prisma.BoardTopicInclude;

// Fail `pnpm run typecheck` if the hand-written record drifts from its payload.
type _WithCreatorDrift = AssertExact<
  BoardTopicWithCreatorRecord,
  Prisma.BoardTopicGetPayload<{ include: typeof creatorInclude }>
>;
const _withCreatorDrift: _WithCreatorDrift = true;

/** The clauses a search adds to a topic read; none for a term with no text. */
const matchingClauses = (search = ''): Prisma.BoardTopicWhereInput[] =>
  search.trim() === '' ? [] : [boardTopicMatching(search)];

/**
 * Data-access layer for the `BoardTopic` model (ADR-0031). Every list read
 * applies `boardTopicWhere.listed`, so a topic whose creator was removed from
 * the board, and that nobody else posted in, is never shown.
 */
export class BoardTopicRepository {
  /** Store a topic, and answer it with its creator. */
  static async create(data: CreateBoardTopicData): Promise<BoardTopicWithCreatorRecord> {
    return prisma.boardTopic.create({ data, include: creatorInclude });
  }

  /** How many topics were ever started: where the next one's accent comes from. */
  static async count(): Promise<number> {
    return prisma.boardTopic.count();
  }

  /** How many topics a member started since a moment: the daily limit. */
  static async countByCreatorSince(creatorId: string, since: Date): Promise<number> {
    return prisma.boardTopic.count({ where: { creatorId, createdAt: { gte: since } } });
  }

  /** Find a topic the list shows, with its creator. Returns `null` otherwise. */
  static async findListedById(id: string): Promise<BoardTopicWithCreatorRecord | null> {
    return prisma.boardTopic.findFirst({
      where: { id, AND: [boardTopicWhere.listed] },
      include: creatorInclude,
    });
  }

  /**
   * A run of listed topics in the order they were started. The id breaks a
   * tie, so paging never repeats or drops one.
   */
  static async findRun({
    newestFirst,
    skip,
    take,
    search,
    excludeIds = [],
  }: BoardTopicRunQuery): Promise<BoardTopicWithCreatorRecord[]> {
    const direction = newestFirst ? 'desc' : 'asc';

    return prisma.boardTopic.findMany({
      where: {
        AND: [
          boardTopicWhere.listed,
          ...matchingClauses(search),
          ...(excludeIds.length === 0 ? [] : [{ id: { notIn: excludeIds } }]),
        ],
      },
      include: creatorInclude,
      orderBy: [{ createdAt: direction }, { id: direction }],
      skip,
      take,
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

    return prisma.boardTopic.findMany({
      where: { id: { in: ids }, AND: [boardTopicWhere.listed, ...matchingClauses(search)] },
      include: creatorInclude,
    });
  }
}
