/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardMessageRecord } from '@/test-utils/board-record-fixtures';
import { fakeModel, fakeQuery, useFakeModels, type FakeQuery } from '@/test-utils/fake-data-model';

import { boardMessageFilter } from './_internal/board-message-filter';
import { boardMessageSearchFilters } from './_internal/board-message-search-filter';
import { BoardMessageRepository } from './board-message-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const PARENT_ID = 'd'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const inOrder = (direction: 1 | -1, take: number) => [
  ['sort', { createdAt: direction, _id: direction }],
  ['skip', 0],
  ['limit', take],
  ['lean'],
];
const newest = (take: number) => inOrder(-1, take);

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

describe('BoardMessageRepository.search', () => {
  const TERM = { text: 'flexi (disc', authorIds: [AUTHOR_ID], topicIds: [TOPIC_ID] };
  const topic = { title: 'Flexis' };
  const topicsAreStored = (): void => {
    topics.find.mockReturnValueOnce(fakeQuery([{ _id: TOPIC_ID, title: topic.title }]));
  };

  it('counts every match, and lists those found by words or author before those found by topic', async () => {
    const found = boardMessageSearchFilters(TERM);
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
    expect(messages.find.mock.calls).toEqual([[boardMessageSearchFilters(TERM).direct]]);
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
    expect(messages.find.mock.calls).toEqual([[boardMessageSearchFilters(term).direct]]);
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
