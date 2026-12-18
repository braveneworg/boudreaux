/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { CreateBoardMessageData } from '@/lib/types/domain/board';

import {
  boardMessageWhere,
  boardMessagesBefore,
  boardMessagesVisibleTo,
} from './_internal/board-where';
import { containsText, isUnset } from './_internal/where-kit';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardMessage = {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    groupBy: vi.fn(),
  };
  const boardTopic = { update: vi.fn() };
  const boardVote = { count: vi.fn() };
  const models = { boardMessage, boardTopic, boardVote };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const PARENT_ID = 'd'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const AUTHOR_INCLUDE = { author: { select: { id: true, username: true, email: true } } };
const IN_TOPIC_INCLUDE = { ...AUTHOR_INCLUDE, topic: { select: { title: true } } };
const NEWEST_FIRST = [{ createdAt: 'desc' }, { id: 'desc' }];
const OLDEST_FIRST = [{ createdAt: 'asc' }, { id: 'asc' }];

const reader = { id: AUTHOR_ID, isModerator: false };

const createData: CreateBoardMessageData = {
  topicId: TOPIC_ID,
  authorId: AUTHOR_ID,
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'APPROVED',
};

const stored = { id: MESSAGE_ID, ...createData };

describe('BoardMessageRepository', () => {
  describe('create', () => {
    it('stores the message and answers it with its author', async () => {
      vi.mocked(prisma.boardMessage.create).mockResolvedValueOnce(stored as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(1);

      await expect(BoardMessageRepository.create(createData)).resolves.toBe(stored);
      expect(vi.mocked(prisma.boardMessage.create).mock.calls).toEqual([
        [{ data: createData, include: AUTHOR_INCLUDE }],
      ]);
    });

    it('recounts the topic an approved message is in', async () => {
      vi.mocked(prisma.boardMessage.create).mockResolvedValueOnce(stored as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(8);

      await BoardMessageRepository.create(createData);

      expect(vi.mocked(prisma.boardTopic.update).mock.calls).toEqual([
        [{ where: { id: TOPIC_ID }, data: { replyCount: 8 } }],
      ]);
      expect(prisma.boardMessage.update).not.toHaveBeenCalled();
    });

    it('also recounts the message an approved reply is under', async () => {
      const reply = { ...createData, parentId: PARENT_ID };
      vi.mocked(prisma.boardMessage.create).mockResolvedValueOnce({ ...stored, ...reply } as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(8).mockResolvedValueOnce(3);

      await BoardMessageRepository.create(reply);

      expect(vi.mocked(prisma.boardMessage.update).mock.calls).toEqual([
        [{ where: { id: PARENT_ID }, data: { replyCount: 3 } }],
      ]);
    });

    it('counts nothing for a message that is held', async () => {
      const held = { ...createData, status: 'HELD' as const };
      vi.mocked(prisma.boardMessage.create).mockResolvedValueOnce({ ...stored, ...held } as never);

      await BoardMessageRepository.create(held);

      expect(prisma.boardMessage.count).not.toHaveBeenCalled();
      expect(prisma.boardTopic.update).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('reads the message with its author', async () => {
      vi.mocked(prisma.boardMessage.findUnique).mockResolvedValueOnce(null);

      await expect(BoardMessageRepository.findById(MESSAGE_ID)).resolves.toBeNull();
      expect(vi.mocked(prisma.boardMessage.findUnique).mock.calls).toEqual([
        [{ where: { id: MESSAGE_ID }, include: AUTHOR_INCLUDE }],
      ]);
    });
  });

  describe('findPage', () => {
    it('reads the newest thread starters a reader may see', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([stored] as never);

      await expect(BoardMessageRepository.findPage(TOPIC_ID, reader, 30)).resolves.toEqual([
        stored,
      ]);
      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls).toEqual([
        [
          {
            where: {
              topicId: TOPIC_ID,
              AND: [isUnset('parentId'), boardMessagesVisibleTo(reader)],
            },
            include: AUTHOR_INCLUDE,
            orderBy: NEWEST_FIRST,
            take: 30,
          },
        ],
      ]);
    });

    it('starts before the cursor when one is given', async () => {
      const cursor = { at: '2026-12-01T10:00:00.000Z', id: MESSAGE_ID };
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardMessageRepository.findPage(TOPIC_ID, null, 30, cursor);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls[0]?.[0]?.where).toEqual({
        topicId: TOPIC_ID,
        AND: [isUnset('parentId'), boardMessagesVisibleTo(null), boardMessagesBefore(cursor)],
      });
    });
  });

  describe('findReplies', () => {
    it('reads a message’s replies a reader may see, oldest first', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardMessageRepository.findReplies(PARENT_ID, reader, 100);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls).toEqual([
        [
          {
            where: { parentId: PARENT_ID, AND: [boardMessagesVisibleTo(reader)] },
            include: AUTHOR_INCLUDE,
            orderBy: OLDEST_FIRST,
            take: 100,
          },
        ],
      ]);
    });
  });

  describe('countByAuthorSince', () => {
    it('counts what a member wrote since a moment, in any state', async () => {
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(4);

      await expect(BoardMessageRepository.countByAuthorSince(AUTHOR_ID, SINCE)).resolves.toBe(4);
      expect(vi.mocked(prisma.boardMessage.count).mock.calls).toEqual([
        [{ where: { authorId: AUTHOR_ID, createdAt: { gte: SINCE } } }],
      ]);
    });
  });

  describe('search', () => {
    it('finds public messages whose text holds the words, newest first', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardMessageRepository.search({ text: 'flexi (disc' }, 30);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls).toEqual([
        [
          {
            where: { bodyText: containsText('flexi (disc'), AND: [boardMessageWhere.public] },
            include: IN_TOPIC_INCLUDE,
            orderBy: NEWEST_FIRST,
            take: 30,
          },
        ],
      ]);
    });

    it('finds the public messages one member wrote', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardMessageRepository.search({ authorId: AUTHOR_ID }, 30);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls[0]?.[0]?.where).toEqual({
        authorId: AUTHOR_ID,
        AND: [boardMessageWhere.public],
      });
    });
  });

  describe('countPublicByTopicSince', () => {
    it('counts the public messages written in each topic since a moment', async () => {
      vi.mocked(prisma.boardMessage.groupBy).mockResolvedValueOnce([
        { topicId: TOPIC_ID, _count: { _all: 6 } },
      ] as never);

      await expect(BoardMessageRepository.countPublicByTopicSince(SINCE)).resolves.toEqual([
        { topicId: TOPIC_ID, count: 6 },
      ]);
      expect(vi.mocked(prisma.boardMessage.groupBy).mock.calls).toEqual([
        [
          {
            by: ['topicId'],
            where: { createdAt: { gte: SINCE }, AND: [boardMessageWhere.public] },
            _count: { _all: true },
          },
        ],
      ]);
    });
  });

  describe('findParticipantIds', () => {
    it('lists who wrote the topic’s public messages, earliest first, the id breaking a tie', async () => {
      vi.mocked(prisma.boardMessage.groupBy).mockResolvedValueOnce([
        { authorId: AUTHOR_ID },
        { authorId: PARENT_ID },
      ] as never);

      await expect(BoardMessageRepository.findParticipantIds(TOPIC_ID)).resolves.toEqual([
        AUTHOR_ID,
        PARENT_ID,
      ]);
      expect(vi.mocked(prisma.boardMessage.groupBy).mock.calls).toEqual([
        [
          {
            by: ['authorId'],
            where: { topicId: TOPIC_ID, AND: [boardMessageWhere.public] },
            _min: { createdAt: true },
            orderBy: [{ _min: { createdAt: 'asc' } }, { authorId: 'asc' }],
          },
        ],
      ]);
    });
  });
});
