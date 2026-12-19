/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { CreateBoardTopicData } from '@/lib/types/domain/board-records';

import { boardTopicMatching, boardTopicWhere } from './_internal/board-where';
import { BoardTopicRepository } from './board-topic-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    boardTopic: {
      create: vi.fn(),
      count: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

const TOPIC_ID = 'a'.repeat(24);
const OTHER_ID = 'b'.repeat(24);
const CREATOR_ID = 'c'.repeat(24);
const SINCE = new Date('2026-12-16T00:00:00.000Z');

const CREATOR_INCLUDE = { creator: { select: { id: true, username: true, email: true } } };

const createData: CreateBoardTopicData = {
  creatorId: CREATOR_ID,
  title: 'Flexi discs',
  description: 'Who still presses them?',
  category: 'RECORDS',
  tags: ['flexi'],
  accent: 'pink',
};

const stored = { id: TOPIC_ID, ...createData };

describe('BoardTopicRepository', () => {
  describe('create', () => {
    it('stores the topic and answers it with its creator', async () => {
      vi.mocked(prisma.boardTopic.create).mockResolvedValueOnce(stored as never);

      await expect(BoardTopicRepository.create(createData)).resolves.toBe(stored);
      expect(vi.mocked(prisma.boardTopic.create).mock.calls).toEqual([
        [{ data: createData, include: CREATOR_INCLUDE }],
      ]);
    });
  });

  describe('count', () => {
    it('counts every topic ever started', async () => {
      vi.mocked(prisma.boardTopic.count).mockResolvedValueOnce(12);

      await expect(BoardTopicRepository.count()).resolves.toBe(12);
      expect(vi.mocked(prisma.boardTopic.count).mock.calls).toEqual([[]]);
    });
  });

  describe('countByCreatorSince', () => {
    it('counts the topics a member started since a moment', async () => {
      vi.mocked(prisma.boardTopic.count).mockResolvedValueOnce(2);

      await expect(BoardTopicRepository.countByCreatorSince(CREATOR_ID, SINCE)).resolves.toBe(2);
      expect(vi.mocked(prisma.boardTopic.count).mock.calls).toEqual([
        [{ where: { creatorId: CREATOR_ID, createdAt: { gte: SINCE } } }],
      ]);
    });
  });

  describe('findListedById', () => {
    it('reads a topic only while the list shows it', async () => {
      vi.mocked(prisma.boardTopic.findFirst).mockResolvedValueOnce(null);

      await expect(BoardTopicRepository.findListedById(TOPIC_ID)).resolves.toBeNull();
      expect(vi.mocked(prisma.boardTopic.findFirst).mock.calls).toEqual([
        [{ where: { id: TOPIC_ID, AND: [boardTopicWhere.listed] }, include: CREATOR_INCLUDE }],
      ]);
    });
  });

  describe('findRun', () => {
    it('reads a run of listed topics, newest first', async () => {
      vi.mocked(prisma.boardTopic.findMany).mockResolvedValueOnce([stored] as never);

      await expect(
        BoardTopicRepository.findRun({ newestFirst: true, skip: 20, take: 21 })
      ).resolves.toEqual([stored]);
      expect(vi.mocked(prisma.boardTopic.findMany).mock.calls).toEqual([
        [
          {
            where: { AND: [boardTopicWhere.listed] },
            include: CREATOR_INCLUDE,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: 20,
            take: 21,
          },
        ],
      ]);
    });

    it('reads oldest first when asked', async () => {
      vi.mocked(prisma.boardTopic.findMany).mockResolvedValueOnce([]);

      await BoardTopicRepository.findRun({ newestFirst: false, skip: 0, take: 21 });

      expect(vi.mocked(prisma.boardTopic.findMany).mock.calls[0]?.[0]?.orderBy).toEqual([
        { createdAt: 'asc' },
        { id: 'asc' },
      ]);
    });

    it('narrows the run to a search and leaves out the topics already placed', async () => {
      vi.mocked(prisma.boardTopic.findMany).mockResolvedValueOnce([]);

      await BoardTopicRepository.findRun({
        newestFirst: true,
        skip: 0,
        take: 21,
        search: 'flexi',
        excludeIds: [OTHER_ID],
      });

      expect(vi.mocked(prisma.boardTopic.findMany).mock.calls[0]?.[0]?.where).toEqual({
        AND: [boardTopicWhere.listed, boardTopicMatching('flexi'), { id: { notIn: [OTHER_ID] } }],
      });
    });

    it('adds no filter for a search with no text or an empty exclusion', async () => {
      vi.mocked(prisma.boardTopic.findMany).mockResolvedValueOnce([]);

      await BoardTopicRepository.findRun({
        newestFirst: true,
        skip: 0,
        take: 21,
        search: '  ',
        excludeIds: [],
      });

      expect(vi.mocked(prisma.boardTopic.findMany).mock.calls[0]?.[0]?.where).toEqual({
        AND: [boardTopicWhere.listed],
      });
    });
  });

  describe('findListedByIds', () => {
    it('reads the named topics the list shows, narrowed to a search', async () => {
      vi.mocked(prisma.boardTopic.findMany).mockResolvedValueOnce([stored] as never);

      await expect(BoardTopicRepository.findListedByIds([TOPIC_ID], 'flexi')).resolves.toEqual([
        stored,
      ]);
      expect(vi.mocked(prisma.boardTopic.findMany).mock.calls).toEqual([
        [
          {
            where: {
              id: { in: [TOPIC_ID] },
              AND: [boardTopicWhere.listed, boardTopicMatching('flexi')],
            },
            include: CREATOR_INCLUDE,
          },
        ],
      ]);
    });

    it('asks nothing for no ids', async () => {
      await expect(BoardTopicRepository.findListedByIds([])).resolves.toEqual([]);
      expect(prisma.boardTopic.findMany).not.toHaveBeenCalled();
    });
  });
});
