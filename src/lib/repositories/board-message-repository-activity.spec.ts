/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { boardMessageWhere } from './_internal/board-where';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => ({ prisma: { boardMessage: { groupBy: vi.fn() } } }));

// The same repository as `board-message-repository.spec.ts`, for the two
// reads that group a topic's messages: how busy it was, and who wrote in it.

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const OTHER_AUTHOR_ID = 'd'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

describe('BoardMessageRepository', () => {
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
        { authorId: OTHER_AUTHOR_ID },
      ] as never);

      await expect(BoardMessageRepository.findParticipantIds(TOPIC_ID)).resolves.toEqual([
        AUTHOR_ID,
        OTHER_AUTHOR_ID,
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
