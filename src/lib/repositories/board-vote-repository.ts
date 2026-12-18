/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardOwnVote } from '@/lib/constants/board';
import { prisma } from '@/lib/prisma';
import type { BoardVoteOutcome } from '@/lib/types/domain/board';
import type {
  BoardTopicActivity,
  BoardVoteRecord,
  CastBoardVoteData,
} from '@/lib/types/domain/board-records';

import { BOARD_WRITE_ATTEMPTS, recountVotes } from './_internal/board-counts';
import { runQuery } from './_internal/map-prisma-error';
import { retryOnWriteConflict } from './_internal/write-conflict';

import type { BoardCountClient } from './_internal/board-counts';
import type { AssertExact } from './_internal/drift';
import type { Prisma } from '@prisma/client';

const voteSelect = { messageId: true, value: true } as const satisfies Prisma.BoardVoteSelect;

// Fail `pnpm run typecheck` if the hand-written record drifts from its payload.
type _VoteDrift = AssertExact<
  BoardVoteRecord,
  Prisma.BoardVoteGetPayload<{ select: typeof voteSelect }>
>;
const _voteDrift: _VoteDrift = true;

/**
 * Write one vote, and answer the vote its caster then holds: the value cast,
 * or 0 when it took back the same vote. A switched vote counts as cast now.
 */
const writeVote = async (tx: BoardCountClient, vote: CastBoardVoteData): Promise<BoardOwnVote> => {
  const { messageId, userId, value } = vote;
  const where = { messageId_userId: { messageId, userId } };
  const held = await tx.boardVote.findUnique({ where, select: { value: true } });

  if (held === null) {
    await tx.boardVote.create({ data: vote });
    return value;
  }

  if (held.value === value) {
    await tx.boardVote.delete({ where });
    return 0;
  }

  await tx.boardVote.update({ where, data: { value, createdAt: new Date() } });
  return value;
};

/**
 * Data-access layer for the votes on board messages (ADR-0031). A member
 * holds at most one vote on a message (`@@unique([messageId, userId])`), and
 * the message carries the count each way.
 */
export class BoardVoteRepository {
  /**
   * Cast a vote: a first one is stored, the same one again is taken back, the
   * other one switches. The message's counts are rewritten in the same
   * transaction. It writes the message row first: two votes on one message,
   * or one member's double click, then conflict and run in turn, so neither
   * a count nor the one-vote rule can be raced. A message that does not
   * exist fails with `NOT_FOUND`.
   */
  static async cast(vote: CastBoardVoteData): Promise<BoardVoteOutcome> {
    return retryOnWriteConflict(
      () =>
        runQuery(() =>
          prisma.$transaction(async (tx) => {
            await tx.boardMessage.update({
              where: { id: vote.messageId },
              data: { updatedAt: new Date() },
            });
            const myVote = await writeVote(tx, vote);
            const counts = await recountVotes(tx, vote.messageId);

            return { ...counts, myVote };
          })
        ),
      BOARD_WRITE_ATTEMPTS
    );
  }

  /** One member's votes on the named messages. */
  static async findByUser(userId: string, messageIds: string[]): Promise<BoardVoteRecord[]> {
    if (messageIds.length === 0) {
      return [];
    }

    return prisma.boardVote.findMany({
      where: { userId, messageId: { in: messageIds } },
      select: voteSelect,
    });
  }

  /** How many votes were cast in each topic since a moment. */
  static async countByTopicSince(since: Date): Promise<BoardTopicActivity[]> {
    const groups = await prisma.boardVote.groupBy({
      by: ['topicId'],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    });

    return groups.map(({ topicId, _count }) => ({ topicId, count: _count._all }));
  }
}
