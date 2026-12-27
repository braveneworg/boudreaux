/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { boardTopicFilter, boardTopicMatching } from './_internal/board-topic-filter';
import { BoardTopicRepository } from './board-topic-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const topics = fakeModel();
const users = fakeModel();

const TOPIC_ID = 'a'.repeat(24);
const CREATOR_ID = 'c'.repeat(24);
const STORED = { _id: TOPIC_ID, creatorId: CREATOR_ID, title: 'Flexi discs', tags: ['flexi'] };

beforeEach(() => {
  useFakeModels({ boardTopic: topics, user: users });
  users.find.mockImplementation(() =>
    fakeQuery([{ _id: CREATOR_ID, username: 'ann', email: 'a@b.c' }])
  );
});

describe('BoardTopicRepository.findPicked', () => {
  const PAGE = { skip: 20, take: 21 };

  it('reads the topics with a tag: by its place among their tags, then newest first', async () => {
    topics.aggregate.mockResolvedValueOnce([{ ...STORED, tagPlace: 0 }]);

    await expect(
      BoardTopicRepository.findPicked({ ...PAGE, pick: { kind: 'tag', value: 'flexi' } })
    ).resolves.toMatchObject([{ id: TOPIC_ID, tags: ['flexi'], creator: { username: 'ann' } }]);
    expect(topics.aggregate.mock.calls).toEqual([
      [
        [
          { $match: { $and: [{ tags: 'flexi' }, boardTopicFilter.listed] } },
          { $set: { tagPlace: { $indexOfArray: ['$tags', { $literal: 'flexi' }] } } },
          { $sort: { tagPlace: 1, createdAt: -1, _id: -1 } },
          { $skip: 20 },
          { $limit: 21 },
        ],
      ],
    ]);
  });

  it('reads the topics in a category newest first, narrowed to a search', async () => {
    topics.aggregate.mockResolvedValueOnce([]);

    await BoardTopicRepository.findPicked({
      ...PAGE,
      pick: { kind: 'category', value: 'RECORDS' },
      search: 'flexi',
    });

    expect(topics.aggregate.mock.calls).toEqual([
      [
        [
          {
            $match: {
              $and: [
                { category: 'RECORDS' },
                boardTopicFilter.listed,
                await boardTopicMatching('flexi'),
              ],
            },
          },
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: 20 },
          { $limit: 21 },
        ],
      ],
    ]);
  });
});
