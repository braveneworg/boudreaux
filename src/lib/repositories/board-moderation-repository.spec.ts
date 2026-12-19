/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';
import type { BoardMessageDecision } from '@/lib/types/domain/board-records';

import { boardMessageWhere } from './_internal/board-where';
import { isPresent, isUnset } from './_internal/where-kit';
import { BoardModerationRepository } from './board-moderation-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => {
  const boardMessage = {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  };
  const boardTopic = { update: vi.fn(), updateMany: vi.fn() };
  const boardMember = { upsert: vi.fn(), updateMany: vi.fn() };
  const boardVote = { count: vi.fn() };
  const models = { boardMessage, boardTopic, boardMember, boardVote };
  return {
    prisma: {
      ...models,
      $transaction: vi.fn(async (fn: (tx: typeof models) => Promise<unknown>) => fn(models)),
    },
  };
});

const MESSAGE_ID = 'a'.repeat(24);
const TOPIC_ID = 'b'.repeat(24);
const PARENT_ID = 'c'.repeat(24);
const USER_ID = 'd'.repeat(24);
const MODERATOR_ID = 'e'.repeat(24);
const AT = new Date('2026-12-17T09:00:00.000Z');

const AUTHOR_INCLUDE = { author: { select: { id: true, username: true, email: true } } };

const approve: BoardMessageDecision = {
  status: 'APPROVED',
  decidedBy: MODERATOR_ID,
  decidedAt: AT,
};

const decided = { id: MESSAGE_ID, topicId: TOPIC_ID, parentId: PARENT_ID, status: 'APPROVED' };

describe('BoardModerationRepository', () => {
  describe('findHeld', () => {
    it('reads the messages awaiting approval, the longest wait first', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardModerationRepository.findHeld(50);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls).toEqual([
        [
          {
            where: boardMessageWhere.held,
            include: { ...AUTHOR_INCLUDE, topic: { select: { title: true } } },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 50,
          },
        ],
      ]);
    });
  });

  describe('countHeld', () => {
    it('counts the messages awaiting approval', async () => {
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(3);

      await expect(BoardModerationRepository.countHeld()).resolves.toBe(3);
      expect(vi.mocked(prisma.boardMessage.count).mock.calls).toEqual([
        [{ where: boardMessageWhere.held }],
      ]);
    });
  });

  describe('decide', () => {
    it('writes the decision only onto a message that is still held', async () => {
      vi.mocked(prisma.boardMessage.updateMany).mockResolvedValueOnce({ count: 1 });
      vi.mocked(prisma.boardMessage.findUnique).mockResolvedValueOnce(decided as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(1).mockResolvedValueOnce(1);

      await expect(BoardModerationRepository.decide(MESSAGE_ID, approve)).resolves.toBe(decided);
      expect(vi.mocked(prisma.boardMessage.updateMany).mock.calls).toEqual([
        [{ where: { id: MESSAGE_ID, status: 'HELD' }, data: approve }],
      ]);
      expect(vi.mocked(prisma.boardMessage.findUnique).mock.calls).toEqual([
        [{ where: { id: MESSAGE_ID }, include: AUTHOR_INCLUDE }],
      ]);
    });

    it('counts an approved message on its topic and on the message it replies to', async () => {
      vi.mocked(prisma.boardMessage.updateMany).mockResolvedValueOnce({ count: 1 });
      vi.mocked(prisma.boardMessage.findUnique).mockResolvedValueOnce(decided as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(9).mockResolvedValueOnce(2);

      await BoardModerationRepository.decide(MESSAGE_ID, approve);

      expect(vi.mocked(prisma.boardTopic.update).mock.calls).toEqual([
        [{ where: { id: TOPIC_ID }, data: { replyCount: 9 } }],
      ]);
      expect(vi.mocked(prisma.boardMessage.update).mock.calls).toEqual([
        [{ where: { id: PARENT_ID }, data: { replyCount: 2 } }],
      ]);
    });

    it('counts nothing for a message a moderator removed', async () => {
      vi.mocked(prisma.boardMessage.updateMany).mockResolvedValueOnce({ count: 1 });
      vi.mocked(prisma.boardMessage.findUnique).mockResolvedValueOnce({
        ...decided,
        status: 'REMOVED',
      } as never);

      await BoardModerationRepository.decide(MESSAGE_ID, { ...approve, status: 'REMOVED' });

      expect(prisma.boardTopic.update).not.toHaveBeenCalled();
    });

    it('answers null for a message someone already decided', async () => {
      vi.mocked(prisma.boardMessage.updateMany).mockResolvedValueOnce({ count: 0 });

      await expect(BoardModerationRepository.decide(MESSAGE_ID, approve)).resolves.toBeNull();
      expect(prisma.boardMessage.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('removeMember', () => {
    const noMessages = (): void => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);
    };

    it('stamps the member, hides their messages and marks their topics', async () => {
      noMessages();

      await BoardModerationRepository.removeMember(USER_ID, MODERATOR_ID, AT);

      expect(vi.mocked(prisma.boardMember.upsert).mock.calls).toEqual([
        [
          {
            where: { userId: USER_ID },
            create: { userId: USER_ID, removedAt: AT, removedBy: MODERATOR_ID },
            update: { removedAt: AT, removedBy: MODERATOR_ID },
          },
        ],
      ]);
      expect(vi.mocked(prisma.boardMessage.updateMany).mock.calls).toEqual([
        [{ where: { authorId: USER_ID, AND: [isUnset('hiddenAt')] }, data: { hiddenAt: AT } }],
      ]);
      expect(vi.mocked(prisma.boardTopic.updateMany).mock.calls).toEqual([
        [{ where: { creatorId: USER_ID }, data: { creatorRemovedAt: AT } }],
      ]);
    });

    it('recounts each topic and each thread the member wrote in, once', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([
        { topicId: TOPIC_ID, parentId: null },
        { topicId: TOPIC_ID, parentId: PARENT_ID },
        { topicId: TOPIC_ID, parentId: PARENT_ID },
      ] as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(4).mockResolvedValueOnce(1);

      await BoardModerationRepository.removeMember(USER_ID, MODERATOR_ID, AT);

      expect(vi.mocked(prisma.boardMessage.findMany).mock.calls).toEqual([
        [{ where: { authorId: USER_ID }, select: { topicId: true, parentId: true } }],
      ]);
      expect(vi.mocked(prisma.boardTopic.update).mock.calls).toEqual([
        [{ where: { id: TOPIC_ID }, data: { replyCount: 4 } }],
      ]);
      expect(vi.mocked(prisma.boardMessage.update).mock.calls).toEqual([
        [{ where: { id: PARENT_ID }, data: { replyCount: 1 } }],
      ]);
    });
  });

  describe('restoreMember', () => {
    it('clears the member’s removal, their messages’ and their topics’', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([]);

      await BoardModerationRepository.restoreMember(USER_ID);

      expect(vi.mocked(prisma.boardMember.updateMany).mock.calls).toEqual([
        [{ where: { userId: USER_ID }, data: { removedAt: null, removedBy: null } }],
      ]);
      expect(vi.mocked(prisma.boardMessage.updateMany).mock.calls).toEqual([
        [{ where: { authorId: USER_ID, ...isPresent('hiddenAt') }, data: { hiddenAt: null } }],
      ]);
      expect(vi.mocked(prisma.boardTopic.updateMany).mock.calls).toEqual([
        [{ where: { creatorId: USER_ID }, data: { creatorRemovedAt: null } }],
      ]);
    });

    it('recounts what the member wrote in', async () => {
      vi.mocked(prisma.boardMessage.findMany).mockResolvedValueOnce([
        { topicId: TOPIC_ID, parentId: null },
      ] as never);
      vi.mocked(prisma.boardMessage.count).mockResolvedValueOnce(6);

      await BoardModerationRepository.restoreMember(USER_ID);

      expect(vi.mocked(prisma.boardTopic.update).mock.calls).toEqual([
        [{ where: { id: TOPIC_ID }, data: { replyCount: 6 } }],
      ]);
    });
  });
});
