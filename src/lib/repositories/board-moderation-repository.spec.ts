/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageDecision } from '@/lib/types/domain/board-records';
import { BOARD_ANN, boardMessageRecord } from '@/test-utils/board-record-fixtures';
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import { boardMessageFilter } from './_internal/board-message-filter';
import { isPresent, isUnset } from './_internal/filter-kit';
import { BoardModerationRepository } from './board-moderation-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const MESSAGE_ID = 'a'.repeat(24);
const TOPIC_ID = 'b'.repeat(24);
const PARENT_ID = 'c'.repeat(24);
const USER_ID = 'd'.repeat(24);
const MODERATOR_ID = 'e'.repeat(24);
const AT = new Date('2026-12-17T09:00:00.000Z');
const IN_SESSION = [['session', FAKE_SESSION]];

const approve: BoardMessageDecision = {
  status: 'APPROVED',
  decidedBy: MODERATOR_ID,
  decidedAt: AT,
};

const MESSAGE = {
  ...boardMessageRecord(MESSAGE_ID, { createdAt: AT, author: BOARD_ANN, authorId: BOARD_ANN.id }),
  ...approve,
  topicId: TOPIC_ID,
  parentId: PARENT_ID,
};
const { id: _id, author, ...fields } = MESSAGE;
const STORED = { _id, ...fields };
const STORED_AUTHOR = { _id: author.id, username: author.username, email: author.email };

const messages = fakeModel();
const topics = fakeModel();
const members = fakeModel();
const users = fakeModel();

/** Have the next write of many messages match this many. */
const messagesMatched = (matchedCount: number): FakeQuery => {
  const writing = fakeQuery({ matchedCount });
  messages.updateMany.mockReturnValueOnce(writing);
  return writing;
};

/** Have the next counts of messages answer these, in turn. */
const countsAre = (...counts: number[]): void => {
  for (const count of counts) messages.countDocuments.mockReturnValueOnce(fakeQuery(count));
};

describe('BoardModerationRepository', () => {
  beforeEach(() => {
    const boardModels = { boardMessage: messages, boardTopic: topics, boardMember: members };
    useFakeModels({ ...boardModels, user: users });
    users.find.mockImplementation(() => fakeQuery([STORED_AUTHOR]));
    for (const { updateOne, updateMany } of [messages, topics, members]) {
      updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
      updateMany.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    }
  });

  describe('findHeld', () => {
    it('reads the messages awaiting approval, the longest wait first', async () => {
      const finding = fakeQuery([STORED]);
      messages.find.mockReturnValueOnce(finding);
      topics.find.mockReturnValueOnce(fakeQuery([{ _id: TOPIC_ID, title: 'Flexis' }]));

      await expect(BoardModerationRepository.findHeld(50)).resolves.toEqual([
        { ...MESSAGE, topic: { title: 'Flexis' } },
      ]);
      expect(messages.find.mock.calls).toEqual([[boardMessageFilter.held]]);
      expect(finding.chain).toEqual([
        ['sort', { createdAt: 1, _id: 1 }],
        ['skip', 0],
        ['limit', 50],
        ['lean'],
      ]);
    });
  });

  describe('countHeld', () => {
    it('counts the messages awaiting approval', async () => {
      countsAre(3);

      await expect(BoardModerationRepository.countHeld()).resolves.toBe(3);
      expect(messages.countDocuments.mock.calls).toEqual([[boardMessageFilter.held]]);
    });
  });

  describe('decide', () => {
    /** Have the decision go through, and the message then read as this. */
    const decidedAs = (stored: object): FakeQuery => {
      const reading = fakeQuery(stored);
      messages.findOne.mockReturnValueOnce(reading);
      return reading;
    };

    it('writes the decision only onto a message that is still held', async () => {
      const writing = messagesMatched(1);
      const reading = decidedAs(STORED);
      countsAre(1, 1);

      await expect(BoardModerationRepository.decide(MESSAGE_ID, approve)).resolves.toEqual(MESSAGE);
      expect(messages.updateMany.mock.calls).toEqual([
        [{ _id: MESSAGE_ID, ...boardMessageFilter.held }, { $set: approve }],
      ]);
      expect(messages.findOne.mock.calls).toEqual([[{ _id: MESSAGE_ID }]]);
      expect([writing.chain, reading.chain]).toEqual([
        IN_SESSION,
        [...IN_SESSION, ['orFail'], ['lean']],
      ]);
    });

    it('counts an approved message on its topic and on the message it replies to', async () => {
      decidedAs(STORED);
      countsAre(9, 2);

      await BoardModerationRepository.decide(MESSAGE_ID, approve);

      expect(topics.updateOne.mock.calls).toEqual([
        [{ _id: TOPIC_ID }, { $set: { replyCount: 9 } }],
      ]);
      expect(messages.updateOne.mock.calls).toEqual([
        [{ _id: PARENT_ID }, { $set: { replyCount: 2 } }],
      ]);
    });

    it('counts nothing for a message a moderator removed', async () => {
      decidedAs({ ...STORED, status: 'REMOVED' });

      await BoardModerationRepository.decide(MESSAGE_ID, { ...approve, status: 'REMOVED' });

      expect(topics.updateOne).not.toHaveBeenCalled();
    });

    it('answers null for a message someone already decided', async () => {
      messagesMatched(0);

      await expect(BoardModerationRepository.decide(MESSAGE_ID, approve)).resolves.toBeNull();
      expect(messages.findOne).not.toHaveBeenCalled();
    });
  });

  describe('removeMember', () => {
    it('stamps the member, hides their messages and marks their topics', async () => {
      const upserting = fakeQuery({ matchedCount: 0 });
      members.updateOne.mockReturnValueOnce(upserting);
      const hiding = messagesMatched(2);
      const marking = fakeQuery({ matchedCount: 1 });
      topics.updateMany.mockReturnValueOnce(marking);
      messages.find.mockReturnValueOnce(fakeQuery([]));

      await BoardModerationRepository.removeMember(USER_ID, MODERATOR_ID, AT);

      expect(members.updateOne.mock.calls).toEqual([
        [
          { userId: USER_ID },
          { $set: { removedAt: AT, removedBy: MODERATOR_ID } },
          { upsert: true },
        ],
      ]);
      expect(messages.updateMany.mock.calls).toEqual([
        [{ authorId: USER_ID, ...isUnset('hiddenAt') }, { $set: { hiddenAt: AT } }],
      ]);
      expect(topics.updateMany.mock.calls).toEqual([
        [{ creatorId: USER_ID }, { $set: { creatorRemovedAt: AT } }],
      ]);
      expect([upserting.chain, hiding.chain, marking.chain]).toEqual([
        IN_SESSION,
        IN_SESSION,
        IN_SESSION,
      ]);
    });

    it('recounts each topic and each thread the member wrote in, once', async () => {
      messages.find.mockReturnValueOnce(
        fakeQuery([
          { topicId: TOPIC_ID },
          { topicId: TOPIC_ID, parentId: PARENT_ID },
          { topicId: TOPIC_ID, parentId: PARENT_ID },
        ])
      );
      countsAre(4, 1);

      await BoardModerationRepository.removeMember(USER_ID, MODERATOR_ID, AT);

      expect(messages.find.mock.calls).toEqual([
        [{ authorId: USER_ID }, { topicId: 1, parentId: 1 }],
      ]);
      expect(topics.updateOne.mock.calls).toEqual([
        [{ _id: TOPIC_ID }, { $set: { replyCount: 4 } }],
      ]);
      expect(messages.updateOne.mock.calls).toEqual([
        [{ _id: PARENT_ID }, { $set: { replyCount: 1 } }],
      ]);
    });
  });

  describe('restoreMember', () => {
    it('clears the member’s removal, their messages’ and their topics’', async () => {
      const clearing = fakeQuery({ matchedCount: 1 });
      members.updateOne.mockReturnValueOnce(clearing);
      const showing = messagesMatched(2);
      const marking = fakeQuery({ matchedCount: 1 });
      topics.updateMany.mockReturnValueOnce(marking);
      messages.find.mockReturnValueOnce(fakeQuery([]));

      await BoardModerationRepository.restoreMember(USER_ID);

      expect(members.updateOne.mock.calls).toEqual([
        [{ userId: USER_ID }, { $set: { removedAt: null, removedBy: null } }],
      ]);
      expect(messages.updateMany.mock.calls).toEqual([
        [{ authorId: USER_ID, ...isPresent('hiddenAt') }, { $set: { hiddenAt: null } }],
      ]);
      expect(topics.updateMany.mock.calls).toEqual([
        [{ creatorId: USER_ID }, { $set: { creatorRemovedAt: null } }],
      ]);
      expect([clearing.chain, showing.chain, marking.chain]).toEqual([
        IN_SESSION,
        IN_SESSION,
        IN_SESSION,
      ]);
    });

    it('recounts what the member wrote in', async () => {
      messages.find.mockReturnValueOnce(fakeQuery([{ topicId: TOPIC_ID, parentId: null }]));
      countsAre(6);

      await BoardModerationRepository.restoreMember(USER_ID);

      expect(topics.updateOne.mock.calls).toEqual([
        [{ _id: TOPIC_ID }, { $set: { replyCount: 6 } }],
      ]);
    });
  });
});
