/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type {
  CastBoardVoteData,
  CreateBoardMessageData,
  CreateBoardTopicData,
} from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardFailureOf } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeModel,
} from '@/test-utils/fake-data-model';

import { isPresent } from './_internal/filter-kit';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { BoardVoteRepository } from './board-vote-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The three writes a member makes on the board share one rule: each claims
// its member's row first and stores nothing for a removed member. What
// MongoDB makes of the claim is `services/board-removed-member-writes.contract.spec.ts`.

const MEMBER_ID = 'a'.repeat(24);
const TOPIC_ID = 'b'.repeat(24);
const MESSAGE_ID = 'c'.repeat(24);

const members = fakeModel();
const messages = fakeModel();
const topics = fakeModel();
const votes = fakeModel();
const users = fakeModel();
const others = [messages, topics, votes, users];

const message: CreateBoardMessageData = {
  topicId: TOPIC_ID,
  authorId: MEMBER_ID,
  parentId: null,
  bodyHtml: '<p>hi</p>',
  bodyText: 'hi',
  hasLink: false,
  status: 'HELD',
};
const topic: CreateBoardTopicData = {
  creatorId: MEMBER_ID,
  title: 'Flexi discs',
  description: '',
  category: 'RECORDS',
  tags: [],
  accent: 'pink',
};
const vote: CastBoardVoteData = {
  messageId: MESSAGE_ID,
  topicId: TOPIC_ID,
  userId: MEMBER_ID,
  value: 1,
};

const WRITES = [
  { name: 'a message', write: () => BoardMessageRepository.create(message) },
  { name: 'a topic', write: () => BoardTopicRepository.create(topic) },
  { name: 'a vote', write: () => BoardVoteRepository.cast(vote) },
];

/** The order of the first call any of a model's methods took, among every mock's calls. */
const firstCallOf = (model: FakeModel): number =>
  Math.min(...Object.values(model).flatMap(({ mock }) => mock.invocationCallOrder));

const callsOf = (model: FakeModel): unknown[][] =>
  Object.values(model).flatMap(({ mock }) => mock.calls);

beforeEach(() => {
  useFakeModels({
    boardMember: members,
    boardMessage: messages,
    boardTopic: topics,
    boardVote: votes,
    user: users,
  });
  members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  members.countDocuments.mockImplementation(() => fakeQuery(0));
  users.find.mockImplementation(() => fakeQuery([{ ...BOARD_ANN, _id: MEMBER_ID }]));
  messages.create.mockImplementation(async () => [
    { toObject: () => ({ _id: MESSAGE_ID, ...message }) },
  ]);
  messages.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  topics.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  topics.countDocuments.mockImplementation(() => fakeQuery(0));
  topics.create.mockImplementation(async () => [{ toObject: () => ({ _id: TOPIC_ID, ...topic }) }]);
  votes.findOne.mockImplementation(() => fakeQuery(null));
  votes.countDocuments.mockImplementation(() => fakeQuery(0));
});

describe.each(WRITES)('$name by a member of the board', ({ write }) => {
  it('claims the member’s row before anything else, in its transaction', async () => {
    const claiming = fakeQuery({ matchedCount: 1 });
    members.updateOne.mockReturnValueOnce(claiming);

    await write();

    expect(members.updateOne.mock.calls).toEqual([
      [
        { userId: MEMBER_ID },
        // Never the stored stamp again: MongoDB would skip that write.
        [{ $set: { updatedAt: { $max: [expect.any(Date), { $add: ['$updatedAt', 1] }] } } }],
        { timestamps: false, updatePipeline: true },
      ],
    ]);
    expect(claiming.chain).toEqual([['session', FAKE_SESSION]]);
    expect(members.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
      Math.min(...others.map(firstCallOf))
    );
  });

  it('reads whether the row says removed inside the same transaction', async () => {
    const reading = fakeQuery(0);
    members.countDocuments.mockReturnValueOnce(reading);

    await write();

    expect(members.countDocuments.mock.calls).toEqual([
      [{ userId: MEMBER_ID, ...isPresent('removedAt') }],
    ]);
    expect(reading.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('stores nothing for a removed member, and tells them so in the board’s words', async () => {
    members.countDocuments.mockReturnValueOnce(fakeQuery(1));

    await expect(boardFailureOf(write())).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'You were removed from the message board. You can still read it.',
    });
    expect(others.flatMap(callsOf)).toEqual([]);
  });
});
