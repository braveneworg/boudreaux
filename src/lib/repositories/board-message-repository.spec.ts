/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardMessageRecord } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import {
  boardMessageFilter,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
} from './_internal/board-message-filter';
import { boardMessagesFound } from './_internal/board-message-search-filter';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const PARENT_ID = 'd'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const AUTHOR_FIELDS = { _id: 1, username: 1, email: 1 };
const inOrder = (direction: 1 | -1, take: number) => [
  ['sort', { createdAt: direction, _id: direction }],
  ['skip', 0],
  ['limit', take],
  ['lean'],
];
const newest = (take: number) => inOrder(-1, take);
const oldest = (take: number) => inOrder(1, take);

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

const MESSAGE = boardMessageRecord(MESSAGE_ID, {
  ...createData,
  createdAt: SINCE,
  author: { ...BOARD_ANN, id: AUTHOR_ID },
});
const { id: _id, author, ...fields } = MESSAGE;
const STORED = { _id, ...fields };
const STORED_AUTHOR = { _id: AUTHOR_ID, username: author.username, email: author.email };

const messages = fakeModel();
const topics = fakeModel();
const users = fakeModel();

/** Have the next read of messages answer these. */
const messagesAre = (...stored: object[]): FakeQuery => {
  const finding = fakeQuery(stored);
  messages.find.mockReturnValueOnce(finding);
  return finding;
};

/** Have the next message be stored as this. */
const storedAs = (stored: object): void => {
  messages.create.mockResolvedValueOnce([{ toObject: () => stored }]);
};

/** Have the next counts of messages answer these, in turn. */
const countsAre = (...counts: number[]): void => {
  for (const count of counts) messages.countDocuments.mockReturnValueOnce(fakeQuery(count));
};

beforeEach(() => {
  useFakeModels({ boardMessage: messages, boardTopic: topics, user: users });
  users.find.mockImplementation(() => fakeQuery([STORED_AUTHOR]));
  topics.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  messages.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
});

describe('BoardMessageRepository.create', () => {
  it('stores the message and answers it with its author', async () => {
    const reading = fakeQuery([STORED_AUTHOR]);
    users.find.mockReturnValueOnce(reading);
    storedAs(STORED);
    countsAre(1);

    await expect(BoardMessageRepository.create(createData)).resolves.toEqual(MESSAGE);
    expect(messages.create.mock.calls).toEqual([[[createData], { session: FAKE_SESSION }]]);
    expect(users.find.mock.calls).toEqual([[{ _id: AUTHOR_ID }, AUTHOR_FIELDS]]);
    expect(reading.chain).toEqual([['session', FAKE_SESSION], ['lean']]);
  });

  it('stores nothing when its author is not stored', async () => {
    users.find.mockReturnValueOnce(fakeQuery([]));

    await expect(BoardMessageRepository.create(createData)).rejects.toMatchObject({
      name: 'DataError',
      code: 'UNKNOWN',
    });
    expect(messages.create).not.toHaveBeenCalled();
  });

  it('recounts the topic an approved message is in', async () => {
    storedAs(STORED);
    countsAre(8);

    await BoardMessageRepository.create(createData);

    expect(topics.updateOne.mock.calls).toEqual([[{ _id: TOPIC_ID }, { $set: { replyCount: 8 } }]]);
    expect(messages.updateOne).not.toHaveBeenCalled();
  });

  it('also recounts the message an approved reply is under', async () => {
    storedAs({ ...STORED, parentId: PARENT_ID });
    countsAre(8, 3);

    await BoardMessageRepository.create({ ...createData, parentId: PARENT_ID });

    expect(messages.updateOne.mock.calls).toEqual([
      [{ _id: PARENT_ID }, { $set: { replyCount: 3 } }],
    ]);
  });

  it('counts nothing for a message that is held', async () => {
    storedAs({ ...STORED, status: 'HELD' });

    await BoardMessageRepository.create({ ...createData, status: 'HELD' });

    expect(messages.countDocuments).not.toHaveBeenCalled();
    expect(topics.updateOne).not.toHaveBeenCalled();
  });
});

describe('BoardMessageRepository', () => {
  describe('findById', () => {
    it('reads the message with its author', async () => {
      messagesAre(STORED);

      await expect(BoardMessageRepository.findById(MESSAGE_ID)).resolves.toEqual(MESSAGE);
      expect(messages.find.mock.calls).toEqual([[{ _id: MESSAGE_ID }]]);
      expect(users.find.mock.calls).toEqual([[{ _id: { $in: [AUTHOR_ID] } }, AUTHOR_FIELDS]]);
    });

    it('answers null when there is no such message', async () => {
      messagesAre();

      await expect(BoardMessageRepository.findById(MESSAGE_ID)).resolves.toBeNull();
    });
  });

  describe('findPage', () => {
    it('reads the newest thread starters a reader is shown', async () => {
      const finding = messagesAre({ ...STORED, _id: PARENT_ID, authorId: PARENT_ID }, STORED);

      // The first one's author is not stored, so it is left out.
      await expect(BoardMessageRepository.findPage(TOPIC_ID, reader, 30)).resolves.toEqual([
        MESSAGE,
      ]);
      expect(messages.find.mock.calls).toEqual([
        [{ topicId: TOPIC_ID, $and: [boardThreadStartersFor(reader)] }],
      ]);
      expect(finding.chain).toEqual(newest(30));
    });

    it('starts before the cursor when one is given', async () => {
      const cursor = { at: '2026-12-01T10:00:00.000Z', id: MESSAGE_ID };
      messagesAre();

      await BoardMessageRepository.findPage(TOPIC_ID, null, 30, cursor);

      expect(messages.find.mock.calls).toEqual([
        [{ topicId: TOPIC_ID, $and: [boardThreadStartersFor(null), boardMessagesBefore(cursor)] }],
      ]);
    });

    it('reads nothing for a page of none', async () => {
      await expect(BoardMessageRepository.findPage(TOPIC_ID, null, 0)).resolves.toEqual([]);
      expect(messages.find).not.toHaveBeenCalled();
    });
  });

  describe('findReplies', () => {
    it('reads a message’s replies a reader may see, oldest first', async () => {
      const finding = messagesAre();

      await BoardMessageRepository.findReplies(PARENT_ID, reader, 100);

      expect(messages.find.mock.calls).toEqual([
        [{ parentId: PARENT_ID, ...boardMessagesVisibleTo(reader) }],
      ]);
      expect(finding.chain).toEqual(oldest(100));
    });
  });

  describe('countByAuthorSince', () => {
    it('counts what a member wrote since a moment, in any state', async () => {
      countsAre(4);

      await expect(BoardMessageRepository.countByAuthorSince(AUTHOR_ID, SINCE)).resolves.toBe(4);
      expect(messages.countDocuments.mock.calls).toEqual([
        [{ authorId: AUTHOR_ID, createdAt: { $gte: SINCE } }],
      ]);
    });
  });

  describe('search', () => {
    const TERM = { text: 'flexi (disc', authorIds: [AUTHOR_ID], topicIds: [TOPIC_ID] };
    const topic = { title: 'Flexis' };
    const topicsAreStored = (): void => {
      topics.find.mockReturnValueOnce(fakeQuery([{ _id: TOPIC_ID, title: topic.title }]));
    };

    it('counts every match, and lists those found by words or author before those found by topic', async () => {
      const found = boardMessagesFound(TERM);
      countsAre(7);
      const finding = messagesAre(STORED);
      topicsAreStored();
      const filling = messagesAre({ ...STORED, _id: PARENT_ID });
      topicsAreStored();

      await expect(BoardMessageRepository.search(TERM, 30)).resolves.toEqual({
        total: 7,
        rows: [
          { ...MESSAGE, topic },
          { ...MESSAGE, id: PARENT_ID, topic },
        ],
      });
      expect(messages.countDocuments.mock.calls).toEqual([[found.any]]);
      expect(messages.find.mock.calls).toEqual([[found.direct], [found.byTopic]]);
      expect(finding.chain).toEqual(newest(30));
      expect(filling.chain).toEqual(newest(29));
    });

    it('reads nothing by topic once words and authors fill the list', async () => {
      countsAre(3);
      messagesAre(STORED);
      topicsAreStored();

      const { rows } = await BoardMessageRepository.search(TERM, 1);

      expect(rows).toEqual([{ ...MESSAGE, topic }]);
      expect(messages.find.mock.calls).toEqual([[boardMessagesFound(TERM).direct]]);
    });

    it('reads nothing by topic for a term no topic is about', async () => {
      const term = { ...TERM, topicIds: [] };
      countsAre(0);
      messagesAre();
      topics.find.mockReturnValueOnce(fakeQuery([]));

      await expect(BoardMessageRepository.search(term, 30)).resolves.toEqual({
        total: 0,
        rows: [],
      });
      expect(messages.find.mock.calls).toEqual([[boardMessagesFound(term).direct]]);
    });

    it('leaves out a message whose topic is not stored', async () => {
      countsAre(1);
      messagesAre({ ...STORED, topicId: PARENT_ID });
      topics.find.mockReturnValueOnce(fakeQuery([]));

      const { rows } = await BoardMessageRepository.search({ ...TERM, topicIds: [] }, 30);

      expect(rows).toEqual([]);
    });

    it('finds and counts the public messages one member wrote, newest first', async () => {
      const mine = { authorId: AUTHOR_ID, ...boardMessageFilter.public };
      countsAre(1);
      const finding = messagesAre(STORED);
      topicsAreStored();

      await expect(BoardMessageRepository.search({ authorId: AUTHOR_ID }, 30)).resolves.toEqual({
        total: 1,
        rows: [{ ...MESSAGE, topic }],
      });
      expect(messages.countDocuments.mock.calls).toEqual([[mine]]);
      expect(messages.find.mock.calls).toEqual([[mine]]);
      expect(finding.chain).toEqual(newest(30));
    });
  });
});
