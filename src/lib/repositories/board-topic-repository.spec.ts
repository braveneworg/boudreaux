/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateBoardTopicData } from '@/lib/types/domain/board-records';
import { NOTHING_ARCHIVED } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_SERVER,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import {
  boardTopicAbout,
  boardTopicFilter,
  boardTopicMatching,
} from './_internal/board-topic-filter';
import { BoardTopicRepository } from './board-topic-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const OTHER_ID = 'b'.repeat(24);
const CREATOR_ID = 'c'.repeat(24);
const SINCE = new Date('2026-12-16T00:00:00.000Z');
const AUTHOR_FIELDS = { _id: 1, username: 1, email: 1 };

const createData: CreateBoardTopicData = {
  creatorId: CREATOR_ID,
  title: 'Flexi discs',
  description: 'Who still presses them?',
  category: 'RECORDS',
  tags: ['flexi'],
  accent: 'pink',
};

const STORED = { _id: TOPIC_ID, ...createData, replyCount: 0, createdAt: SINCE, updatedAt: SINCE };
const STORED_CREATOR = { _id: CREATOR_ID, username: 'ann', email: 'ann@example.com' };
const TOPIC = {
  id: TOPIC_ID,
  ...createData,
  replyCount: 0,
  creatorRemovedAt: null,
  archivedAt: null,
  archivedBy: null,
  createdAt: SINCE,
  updatedAt: SINCE,
  creator: { id: CREATOR_ID, username: 'ann', email: 'ann@example.com' },
};

const topics = fakeModel();
const users = fakeModel();
const members = fakeModel();
const picks = fakeModel();

/** Have the next read of topics answer these. */
const topicsAre = (...stored: object[]): FakeQuery => {
  const finding = fakeQuery(stored);
  topics.find.mockReturnValueOnce(finding);
  return finding;
};

const RUN = { newestFirst: true, skip: 0, take: 21 };

describe('BoardTopicRepository', () => {
  beforeEach(() => {
    const board = { boardTopic: topics, boardMember: members, boardArchivedPick: picks };
    useFakeModels({ ...board, user: users });
    picks.find.mockImplementation(() => fakeQuery([]));
    // The creator's member row is claimed first, and says nothing of a removal.
    members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    members.countDocuments.mockImplementation(() => fakeQuery(0));
    users.find.mockImplementation(() => fakeQuery([STORED_CREATOR]));
  });

  describe('create', () => {
    it('stores the topic and answers it with its creator', async () => {
      const reading = fakeQuery([STORED_CREATOR]);
      users.find.mockReturnValueOnce(reading);
      topics.create.mockResolvedValueOnce([{ toObject: () => STORED }]);

      await expect(BoardTopicRepository.create(createData)).resolves.toEqual(TOPIC);
      expect(topics.create.mock.calls).toEqual([[[createData], { session: FAKE_SESSION }]]);
      expect(users.find.mock.calls).toEqual([[{ _id: CREATOR_ID }, AUTHOR_FIELDS]]);
      expect(reading.chain).toEqual([['session', FAKE_SESSION], ['lean']]);
    });

    it('stores nothing when the creator is not stored', async () => {
      users.find.mockReturnValueOnce(fakeQuery([]));

      await expect(BoardTopicRepository.create(createData)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNKNOWN',
      });
      expect(topics.create).not.toHaveBeenCalled();
    });
  });

  describe('count', () => {
    it('counts every topic ever started', async () => {
      topics.countDocuments.mockReturnValueOnce(fakeQuery(12));

      await expect(BoardTopicRepository.count()).resolves.toBe(12);
      expect(topics.countDocuments.mock.calls).toEqual([[]]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      topics.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(BoardTopicRepository.count()).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('countByCreatorSince', () => {
    it('counts the topics a member started since a moment', async () => {
      topics.countDocuments.mockReturnValueOnce(fakeQuery(2));

      await expect(BoardTopicRepository.countByCreatorSince(CREATOR_ID, SINCE)).resolves.toBe(2);
      expect(topics.countDocuments.mock.calls).toEqual([
        [{ creatorId: CREATOR_ID, createdAt: { $gte: SINCE } }],
      ]);
    });
  });

  describe('findListedById', () => {
    it('reads a topic only while the list shows it', async () => {
      topicsAre();

      await expect(BoardTopicRepository.findListedById(TOPIC_ID)).resolves.toBeNull();
      expect(topics.find.mock.calls).toEqual([[{ _id: TOPIC_ID, ...boardTopicFilter.listed }]]);
    });

    it('answers it with its creator', async () => {
      topicsAre(STORED);

      await expect(BoardTopicRepository.findListedById(TOPIC_ID)).resolves.toEqual(TOPIC);
    });
  });

  describe('findRun', () => {
    it('reads a run of listed topics, newest first', async () => {
      const finding = topicsAre(STORED);

      await expect(BoardTopicRepository.findRun({ ...RUN, skip: 20 })).resolves.toEqual([TOPIC]);
      expect(topics.find.mock.calls).toEqual([[{ $and: [boardTopicFilter.listed] }]]);
      expect(finding.chain).toEqual([
        ['sort', { createdAt: -1, _id: -1 }],
        ['skip', 20],
        ['limit', 21],
        ['lean'],
      ]);
      expect(users.find.mock.calls).toEqual([[{ _id: { $in: [CREATOR_ID] } }, AUTHOR_FIELDS]]);
    });

    it('reads oldest first when asked', async () => {
      const finding = topicsAre();

      await BoardTopicRepository.findRun({ ...RUN, newestFirst: false });

      expect(finding.chain[0]).toEqual(['sort', { createdAt: 1, _id: 1 }]);
    });

    it('narrows the run to a search and leaves out the topics already placed', async () => {
      topicsAre();

      await BoardTopicRepository.findRun({ ...RUN, search: 'flexi', excludeIds: [OTHER_ID] });

      expect(topics.find.mock.calls).toEqual([
        [
          {
            $and: [
              boardTopicFilter.listed,
              await boardTopicMatching('flexi', NOTHING_ARCHIVED),
              { _id: { $nin: [OTHER_ID] } },
            ],
          },
        ],
      ]);
    });

    it('adds no filter for a search with no text or an empty exclusion', async () => {
      topicsAre();

      await BoardTopicRepository.findRun({ ...RUN, search: '  ', excludeIds: [] });

      expect(topics.find.mock.calls).toEqual([[{ $and: [boardTopicFilter.listed] }]]);
    });

    it('reads nothing for a run of none', async () => {
      await expect(BoardTopicRepository.findRun({ ...RUN, take: 0 })).resolves.toEqual([]);
      expect(topics.find).not.toHaveBeenCalled();
    });

    it('leaves out a topic whose creator is not stored', async () => {
      topicsAre({ ...STORED, _id: OTHER_ID, creatorId: OTHER_ID }, STORED);

      await expect(BoardTopicRepository.findRun(RUN)).resolves.toEqual([TOPIC]);
    });
  });

  describe('findIdsAbout', () => {
    it('reads the ids of the topics a term is about', async () => {
      const finding = topicsAre({ _id: TOPIC_ID }, { _id: OTHER_ID });

      await expect(BoardTopicRepository.findIdsAbout('#Flexi')).resolves.toEqual([
        TOPIC_ID,
        OTHER_ID,
      ]);
      expect(topics.find.mock.calls).toEqual([
        [boardTopicAbout('#Flexi', NOTHING_ARCHIVED), { _id: 1 }],
      ]);
      expect(finding.chain).toEqual([['lean']]);
    });

    it('asks nothing for a term with no text', async () => {
      await expect(BoardTopicRepository.findIdsAbout(' # ')).resolves.toEqual([]);
      expect(topics.find).not.toHaveBeenCalled();
    });
  });

  describe('findListedByIds', () => {
    it('reads the named topics the list shows, narrowed to a search', async () => {
      topicsAre(STORED);

      await expect(BoardTopicRepository.findListedByIds([TOPIC_ID], 'flexi')).resolves.toEqual([
        TOPIC,
      ]);
      expect(topics.find.mock.calls).toEqual([
        [
          {
            _id: { $in: [TOPIC_ID] },
            $and: [boardTopicFilter.listed, await boardTopicMatching('flexi', NOTHING_ARCHIVED)],
          },
        ],
      ]);
    });

    it('asks nothing for no ids', async () => {
      await expect(BoardTopicRepository.findListedByIds([])).resolves.toEqual([]);
      expect(topics.find).not.toHaveBeenCalled();
    });
  });
});
