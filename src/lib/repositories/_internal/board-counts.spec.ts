/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import { recountAround, recountReplies, recountTopic, recountVotes } from './board-counts';
import { boardMessageFilter } from './board-message-filter';

import type { ClientSession } from 'mongoose';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const MESSAGE_ID = 'b'.repeat(24);
// Safe: the recounts only hand the session on.
const session = FAKE_SESSION as unknown as ClientSession;
const IN_SESSION = [['session', FAKE_SESSION]];
const REQUIRED_IN_SESSION = [['session', FAKE_SESSION], ['orFail']];

const topics = fakeModel();
const messages = fakeModel();
const votes = fakeModel();

/** Have a model's next counts answer these, in turn. */
const counts = (model: typeof messages, ...answers: number[]): FakeQuery[] =>
  answers.map((answer) => {
    const counting = fakeQuery(answer);
    model.countDocuments.mockReturnValueOnce(counting);
    return counting;
  });

/** Have a model's next update go through. */
const updates = (model: typeof messages): FakeQuery => {
  const updating = fakeQuery({ matchedCount: 1 });
  model.updateOne.mockReturnValueOnce(updating);
  return updating;
};

beforeEach(() => {
  useFakeModels({ boardTopic: topics, boardMessage: messages, boardVote: votes });
});

describe('recountTopic', () => {
  it('stores how many public messages the topic holds', async () => {
    const [counting] = counts(messages, 7);
    const updating = updates(topics);

    await recountTopic(TOPIC_ID, session);

    expect(messages.countDocuments.mock.calls).toEqual([
      [{ topicId: TOPIC_ID, ...boardMessageFilter.public }],
    ]);
    expect(topics.updateOne.mock.calls).toEqual([[{ _id: TOPIC_ID }, { $set: { replyCount: 7 } }]]);
    expect([counting?.chain, updating.chain]).toEqual([IN_SESSION, REQUIRED_IN_SESSION]);
  });

  it('fails when the topic is not stored', async () => {
    counts(messages, 0);
    topics.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(recountTopic(TOPIC_ID, session)).rejects.toBe(NO_DOCUMENT);
  });
});

describe('recountReplies', () => {
  it('stores how many public replies the message holds', async () => {
    const [counting] = counts(messages, 3);
    const updating = updates(messages);

    await recountReplies(MESSAGE_ID, session);

    expect(messages.countDocuments.mock.calls).toEqual([
      [{ parentId: MESSAGE_ID, ...boardMessageFilter.public }],
    ]);
    expect(messages.updateOne.mock.calls).toEqual([
      [{ _id: MESSAGE_ID }, { $set: { replyCount: 3 } }],
    ]);
    expect([counting?.chain, updating.chain]).toEqual([IN_SESSION, REQUIRED_IN_SESSION]);
  });
});

describe('recountVotes', () => {
  it('stores and answers the votes each way', async () => {
    const counting = counts(votes, 5, 2);
    const updating = updates(messages);

    await expect(recountVotes(MESSAGE_ID, session)).resolves.toEqual({ upCount: 5, downCount: 2 });
    expect(votes.countDocuments.mock.calls).toEqual([
      [{ messageId: MESSAGE_ID, value: 1 }],
      [{ messageId: MESSAGE_ID, value: -1 }],
    ]);
    expect(messages.updateOne.mock.calls).toEqual([
      [{ _id: MESSAGE_ID }, { $set: { upCount: 5, downCount: 2 } }],
    ]);
    expect([...counting.map(({ chain }) => chain), updating.chain]).toEqual([
      IN_SESSION,
      IN_SESSION,
      REQUIRED_IN_SESSION,
    ]);
  });
});

describe('recountAround', () => {
  it('recounts the topic alone for a message that starts a thread', async () => {
    counts(messages, 1);
    updates(topics);

    await recountAround({ topicId: TOPIC_ID, parentId: null }, session);

    expect(topics.updateOne.mock.calls).toEqual([[{ _id: TOPIC_ID }, { $set: { replyCount: 1 } }]]);
    expect(messages.updateOne).not.toHaveBeenCalled();
  });

  it('recounts the topic and the message a reply is under', async () => {
    counts(messages, 4, 2);
    updates(topics);
    updates(messages);

    await recountAround({ topicId: TOPIC_ID, parentId: MESSAGE_ID }, session);

    expect(topics.updateOne.mock.calls).toEqual([[{ _id: TOPIC_ID }, { $set: { replyCount: 4 } }]]);
    expect(messages.updateOne.mock.calls).toEqual([
      [{ _id: MESSAGE_ID }, { $set: { replyCount: 2 } }],
    ]);
  });
});
