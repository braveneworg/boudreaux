/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardFailureOf } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_DOCUMENT,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { claimOpenPlace } from './board-place-claim';
import { isPresent } from './filter-kit';

import type { ClientSession } from 'mongoose';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const TOPIC_ID = 'a'.repeat(24);
const PARENT_ID = 'b'.repeat(24);
// Safe: the fake models only hand the session on to the queries they answer.
const session = FAKE_SESSION as unknown as ClientSession;

const topics = fakeModel();
const messages = fakeModel();

const inTopic = { topicId: TOPIC_ID, parentId: null };
const inThread = { topicId: TOPIC_ID, parentId: PARENT_ID };
const ARCHIVED = { code: 'NOT_FOUND', message: 'That conversation is no longer here.' };

beforeEach(() => {
  useFakeModels({ boardTopic: topics, boardMessage: messages });
  for (const model of [topics, messages]) {
    model.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    model.countDocuments.mockImplementation(() => fakeQuery(0));
  }
});

describe('claimOpenPlace', () => {
  it('writes the topic’s row before it reads whether it was archived', async () => {
    await claimOpenPlace(inTopic, session);

    expect(topics.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
      topics.countDocuments.mock.invocationCallOrder[0]
    );
  });

  it('reads the archive’s stamp inside the transaction', async () => {
    const reading = fakeQuery(0);
    topics.countDocuments.mockReturnValueOnce(reading);

    await claimOpenPlace(inTopic, session);

    expect(topics.countDocuments.mock.calls).toEqual([
      [{ _id: TOPIC_ID, ...isPresent('archivedAt') }],
    ]);
    expect(reading.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('touches no message for one that starts a thread', async () => {
    await claimOpenPlace(inTopic, session);

    expect(messages.updateOne).not.toHaveBeenCalled();
  });

  it('claims the message a reply is under', async () => {
    await claimOpenPlace(inThread, session);

    expect(messages.updateOne.mock.calls.map(([filter]) => filter)).toEqual([{ _id: PARENT_ID }]);
  });

  it('refuses a message in an archived topic, in words for the member', async () => {
    topics.countDocuments.mockReturnValueOnce(fakeQuery(1));

    await expect(boardFailureOf(claimOpenPlace(inTopic, session))).resolves.toEqual(ARCHIVED);
  });

  it('refuses a reply in an archived thread, in words for the member', async () => {
    messages.countDocuments.mockReturnValueOnce(fakeQuery(1));

    await expect(boardFailureOf(claimOpenPlace(inThread, session))).resolves.toEqual(ARCHIVED);
  });

  it('fails when the topic is not stored', async () => {
    topics.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(claimOpenPlace(inTopic, session)).rejects.toBe(NO_DOCUMENT);
  });
});
