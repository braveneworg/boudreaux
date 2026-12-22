/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, useFakeModels } from '@/test-utils/fake-data-model';

import { boardMessageFilter } from './_internal/board-message-filter';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The same repository as `board-message-repository.spec.ts`, for the two
// reads that group a topic's messages: how busy it was, and who wrote in it.

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const OTHER_AUTHOR_ID = 'd'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const messages = fakeModel();

describe('BoardMessageRepository', () => {
  beforeEach(() => {
    useFakeModels({ boardMessage: messages });
  });

  describe('countPublicByTopicSince', () => {
    it('counts the public messages written in each topic since a moment', async () => {
      messages.aggregate.mockResolvedValueOnce([{ _id: new Types.ObjectId(TOPIC_ID), count: 6 }]);

      await expect(BoardMessageRepository.countPublicByTopicSince(SINCE)).resolves.toEqual([
        { topicId: TOPIC_ID, count: 6 },
      ]);
      expect(messages.aggregate.mock.calls).toEqual([
        [
          [
            { $match: { createdAt: { $gte: SINCE }, ...boardMessageFilter.public } },
            { $group: { _id: '$topicId', count: { $sum: 1 } } },
          ],
        ],
      ]);
    });
  });

  describe('findParticipantIds', () => {
    it('lists who wrote the topic’s public messages, earliest first, the id breaking a tie', async () => {
      messages.aggregate.mockResolvedValueOnce([
        { _id: new Types.ObjectId(AUTHOR_ID) },
        { _id: new Types.ObjectId(OTHER_AUTHOR_ID) },
      ]);

      await expect(BoardMessageRepository.findParticipantIds(TOPIC_ID)).resolves.toEqual([
        AUTHOR_ID,
        OTHER_AUTHOR_ID,
      ]);
      expect(messages.aggregate.mock.calls).toEqual([
        [
          [
            { $match: { topicId: new Types.ObjectId(TOPIC_ID), ...boardMessageFilter.public } },
            { $group: { _id: '$authorId', firstAt: { $min: '$createdAt' } } },
            { $sort: { firstAt: 1, _id: 1 } },
          ],
        ],
      ]);
    });
  });
});
