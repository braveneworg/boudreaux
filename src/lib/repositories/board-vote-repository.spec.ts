/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { CastBoardVoteData } from '@/lib/types/domain/board-records';

import { BoardVoteRepository } from './board-vote-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardVote = {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  };
  const boardMessage = { update: vi.fn(), count: vi.fn() };
  const boardTopic = { update: vi.fn() };
  const models = { boardVote, boardMessage, boardTopic };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const MESSAGE_ID = 'a'.repeat(24);
const TOPIC_ID = 'b'.repeat(24);
const USER_ID = 'c'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const KEY = { messageId_userId: { messageId: MESSAGE_ID, userId: USER_ID } };
const up: CastBoardVoteData = {
  messageId: MESSAGE_ID,
  topicId: TOPIC_ID,
  userId: USER_ID,
  value: 1,
};

/** The counts the recount reads after the vote is written: up, then down. */
const countsAre = (upCount: number, downCount: number): void => {
  vi.mocked(prisma.boardVote.count).mockResolvedValueOnce(upCount).mockResolvedValueOnce(downCount);
};

describe('BoardVoteRepository', () => {
  describe('cast', () => {
    it('stores a first vote and answers the new counts', async () => {
      vi.mocked(prisma.boardVote.findUnique).mockResolvedValueOnce(null);
      countsAre(1, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 1,
        downCount: 0,
        myVote: 1,
      });
      expect(vi.mocked(prisma.boardVote.create).mock.calls).toEqual([[{ data: up }]]);
    });

    it('takes back the vote a member already holds', async () => {
      vi.mocked(prisma.boardVote.findUnique).mockResolvedValueOnce({ value: 1 } as never);
      countsAre(0, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 0,
        downCount: 0,
        myVote: 0,
      });
      expect(vi.mocked(prisma.boardVote.delete).mock.calls).toEqual([[{ where: KEY }]]);
      expect(prisma.boardVote.create).not.toHaveBeenCalled();
    });

    it('switches a vote held the other way', async () => {
      vi.mocked(prisma.boardVote.findUnique).mockResolvedValueOnce({ value: -1 } as never);
      countsAre(1, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 1,
        downCount: 0,
        myVote: 1,
      });
      expect(vi.mocked(prisma.boardVote.update).mock.calls).toEqual([
        [{ where: KEY, data: { value: 1, createdAt: expect.any(Date) } }],
      ]);
    });

    it('writes the message first, so two votes on it conflict instead of miscounting', async () => {
      vi.mocked(prisma.boardVote.findUnique).mockResolvedValueOnce(null);
      countsAre(1, 0);

      await BoardVoteRepository.cast(up);

      expect(vi.mocked(prisma.boardMessage.update).mock.calls[0]).toEqual([
        { where: { id: MESSAGE_ID }, data: { updatedAt: expect.any(Date) } },
      ]);
      expect(vi.mocked(prisma.boardMessage.update).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(prisma.boardVote.findUnique).mock.invocationCallOrder[0] ?? 0
      );
    });

    it('stores the recount on the message', async () => {
      vi.mocked(prisma.boardVote.findUnique).mockResolvedValueOnce(null);
      countsAre(4, 2);

      await BoardVoteRepository.cast(up);

      expect(vi.mocked(prisma.boardMessage.update).mock.calls[1]).toEqual([
        { where: { id: MESSAGE_ID }, data: { upCount: 4, downCount: 2 } },
      ]);
    });
  });

  describe('findByUser', () => {
    it('reads one member’s votes on the named messages', async () => {
      const votes = [{ messageId: MESSAGE_ID, value: -1 }];
      vi.mocked(prisma.boardVote.findMany).mockResolvedValueOnce(votes as never);

      await expect(BoardVoteRepository.findByUser(USER_ID, [MESSAGE_ID])).resolves.toBe(votes);
      expect(vi.mocked(prisma.boardVote.findMany).mock.calls).toEqual([
        [
          {
            where: { userId: USER_ID, messageId: { in: [MESSAGE_ID] } },
            select: { messageId: true, value: true },
          },
        ],
      ]);
    });

    it('asks nothing for no messages', async () => {
      await expect(BoardVoteRepository.findByUser(USER_ID, [])).resolves.toEqual([]);
      expect(prisma.boardVote.findMany).not.toHaveBeenCalled();
    });
  });

  describe('countByTopicSince', () => {
    it('counts the votes cast in each topic since a moment', async () => {
      vi.mocked(prisma.boardVote.groupBy).mockResolvedValueOnce([
        { topicId: TOPIC_ID, _count: { _all: 9 } },
      ] as never);

      await expect(BoardVoteRepository.countByTopicSince(SINCE)).resolves.toEqual([
        { topicId: TOPIC_ID, count: 9 },
      ]);
      expect(vi.mocked(prisma.boardVote.groupBy).mock.calls).toEqual([
        [{ by: ['topicId'], where: { createdAt: { gte: SINCE } }, _count: { _all: true } }],
      ]);
    });
  });
});
