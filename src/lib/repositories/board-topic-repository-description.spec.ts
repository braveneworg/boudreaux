/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardMessageFilter } from '@/lib/repositories/_internal/board-message-filter';
import type { CreateBoardTopicData, NewBoardDescription } from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardFailureOf } from '@/test-utils/board-record-fixtures';
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { BoardTopicRepository } from './board-topic-repository';

// A topic started with a description (ADR-0039): one message of the topic,
// stored and given its media in the transaction that stores the topic.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const CREATOR_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);
const ATTACHMENT_ID = 'd'.repeat(24);
const PICTURE_ID = 'e'.repeat(24);

const topicData: CreateBoardTopicData = {
  creatorId: CREATOR_ID,
  title: 'Flexi discs',
  description: '',
  category: 'RECORDS',
  tags: ['flexi'],
  accent: 'pink',
};
const words = { bodyHtml: '<p>Bendy.</p>', bodyText: 'Bendy.', hasLink: false };
const description: NewBoardDescription = {
  ...words,
  status: 'APPROVED',
  attachmentId: null,
  pictures: [],
};

const topics = fakeModel();
const messages = fakeModel();
const attachments = fakeModel();
const pictures = fakeModel();
const users = fakeModel();
const members = fakeModel();

beforeEach(() => {
  useFakeModels({
    boardTopic: topics,
    boardMessage: messages,
    boardAttachment: attachments,
    boardPicture: pictures,
    user: users,
    boardMember: members,
  });
  members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  members.countDocuments.mockImplementation(() => fakeQuery(0));
  users.find.mockImplementation(() => fakeQuery([{ ...BOARD_ANN, _id: CREATOR_ID }]));
  topics.create.mockImplementation(async ([data]: object[]) => [
    { toObject: () => ({ _id: TOPIC_ID, ...data }) },
  ]);
  messages.create.mockImplementation(async ([data]: object[]) => [
    { toObject: () => ({ _id: MESSAGE_ID, ...data }) },
  ]);
  attachments.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  pictures.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
});

describe('BoardTopicRepository.createWithDescription', () => {
  it('stores the description as a message of the topic, marked as what it is', async () => {
    const stored = await BoardTopicRepository.createWithDescription(topicData, description);

    expect(messages.create.mock.calls).toEqual([
      [
        [
          {
            ...words,
            topicId: TOPIC_ID,
            authorId: CREATOR_ID,
            parentId: null,
            status: 'APPROVED',
            isDescription: true,
          },
        ],
        { session: FAKE_SESSION },
      ],
    ]);
    expect(stored).toMatchObject({
      id: MESSAGE_ID,
      ...words,
      author: { id: CREATOR_ID },
      topic: { id: TOPIC_ID, ...topicData, creator: { id: CREATOR_ID } },
    });
  });

  it('gives the description its attachment and pictures in the same transaction', async () => {
    const said = { alt: 'The van', songFileId: null };

    await BoardTopicRepository.createWithDescription(topicData, {
      ...description,
      attachmentId: ATTACHMENT_ID,
      pictures: [{ pictureId: PICTURE_ID, ...said }],
    });

    expect(attachments.updateOne.mock.calls.map(([, update]) => update)).toEqual([
      { $set: { messageId: MESSAGE_ID } },
    ]);
    expect(pictures.updateOne.mock.calls.map(([, update]) => update)).toEqual([
      { $set: { messageId: MESSAGE_ID, ...said } },
    ]);
  });

  it('counts nothing: a description is not one of the topic’s messages', async () => {
    await BoardTopicRepository.createWithDescription(topicData, description);

    expect(messages.countDocuments).not.toHaveBeenCalled();
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it('fails when its attachment is no longer waiting', async () => {
    attachments.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

    await expect(
      boardFailureOf(
        BoardTopicRepository.createWithDescription(topicData, {
          ...description,
          attachmentId: ATTACHMENT_ID,
        })
      )
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('BoardTopicRepository.findDescription', () => {
  const STORED = {
    _id: MESSAGE_ID,
    ...words,
    topicId: TOPIC_ID,
    authorId: CREATOR_ID,
    isDescription: true,
  };

  it('reads the topic’s description as the reader may see it', async () => {
    messages.find.mockReturnValueOnce(fakeQuery([STORED]));

    await expect(BoardTopicRepository.findDescription(TOPIC_ID, null)).resolves.toMatchObject({
      id: MESSAGE_ID,
      isDescription: true,
      author: { id: CREATOR_ID },
    });
    expect(messages.find.mock.calls).toEqual([
      [{ topicId: TOPIC_ID, parentId: null, isDescription: true, ...boardMessageFilter.public }],
    ]);
  });

  it('answers null for a topic with none the reader may see', async () => {
    messages.find.mockReturnValueOnce(fakeQuery([]));

    await expect(BoardTopicRepository.findDescription(TOPIC_ID, null)).resolves.toBeNull();
  });
});
