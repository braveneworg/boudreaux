/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { CastBoardVoteData } from '@/lib/types/domain/board-records';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  NO_SERVER,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import { BoardVoteRepository } from './board-vote-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const MESSAGE_ID = 'a'.repeat(24);
const TOPIC_ID = 'b'.repeat(24);
const USER_ID = 'c'.repeat(24);
const SINCE = new Date('2026-12-10T00:00:00.000Z');

const KEY = { messageId: MESSAGE_ID, userId: USER_ID };
const up: CastBoardVoteData = {
  messageId: MESSAGE_ID,
  topicId: TOPIC_ID,
  userId: USER_ID,
  value: 1,
};

const votes = fakeModel();
const messages = fakeModel();
const members = fakeModel();

/** Have the member hold this vote on the message, or none. */
const holds = (value: number | null): FakeQuery => {
  const holding = fakeQuery(value === null ? null : { value });
  votes.findOne.mockReturnValueOnce(holding);
  return holding;
};

/** The counts the recount reads after the vote is written: up, then down. */
const countsAre = (upCount: number, downCount: number): void => {
  votes.countDocuments
    .mockReturnValueOnce(fakeQuery(upCount))
    .mockReturnValueOnce(fakeQuery(downCount));
};

describe('BoardVoteRepository', () => {
  beforeEach(() => {
    useFakeModels({ boardVote: votes, boardMessage: messages, boardMember: members });
    // The voter's member row is claimed first, and says nothing of a removal.
    members.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    members.countDocuments.mockImplementation(() => fakeQuery(0));
    messages.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
  });

  describe('cast', () => {
    it('stores a first vote and answers the new counts', async () => {
      const holding = holds(null);
      countsAre(1, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 1,
        downCount: 0,
        myVote: 1,
      });
      expect(votes.findOne.mock.calls).toEqual([[KEY, { value: 1 }]]);
      expect(holding.chain).toEqual([['session', FAKE_SESSION], ['lean']]);
      expect(votes.create.mock.calls).toEqual([[[up], { session: FAKE_SESSION }]]);
    });

    it('takes back the vote a member already holds', async () => {
      const deleting = fakeQuery({ deletedCount: 1 });
      votes.deleteOne.mockReturnValueOnce(deleting);
      holds(1);
      countsAre(0, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 0,
        downCount: 0,
        myVote: 0,
      });
      expect(votes.deleteOne.mock.calls).toEqual([[KEY]]);
      expect(deleting.chain).toEqual([['session', FAKE_SESSION]]);
      expect(votes.create).not.toHaveBeenCalled();
    });

    it('switches a vote held the other way, as cast now', async () => {
      const switching = fakeQuery({ matchedCount: 1 });
      votes.updateOne.mockReturnValueOnce(switching);
      holds(-1);
      countsAre(1, 0);

      await expect(BoardVoteRepository.cast(up)).resolves.toEqual({
        upCount: 1,
        downCount: 0,
        myVote: 1,
      });
      // Mongoose drops a `createdAt` from an update unless its stamps are off.
      expect(votes.updateOne.mock.calls).toEqual([
        [KEY, { $set: { value: 1, createdAt: expect.any(Date) } }, { timestamps: false }],
      ]);
      expect(switching.chain).toEqual([['session', FAKE_SESSION]]);
    });

    it('writes the message first, so two votes on it conflict instead of miscounting', async () => {
      const touching = fakeQuery({ matchedCount: 1 });
      messages.updateOne.mockReturnValueOnce(touching);
      holds(null);
      countsAre(1, 0);

      await BoardVoteRepository.cast(up);

      expect(messages.updateOne.mock.calls[0]).toEqual([
        { _id: MESSAGE_ID },
        // Never the stored stamp again: MongoDB would skip that write.
        [{ $set: { updatedAt: { $max: [expect.any(Date), { $add: ['$updatedAt', 1] }] } } }],
        { timestamps: false, updatePipeline: true },
      ]);
      expect(touching.chain).toEqual([['session', FAKE_SESSION], ['orFail']]);
      expect(messages.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
        votes.findOne.mock.invocationCallOrder[0] ?? 0
      );
    });

    it('stores no vote on a message that is not stored', async () => {
      messages.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(BoardVoteRepository.cast(up)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
      expect(votes.create).not.toHaveBeenCalled();
    });

    it('stores the recount on the message', async () => {
      holds(null);
      countsAre(4, 2);

      await BoardVoteRepository.cast(up);

      expect(messages.updateOne.mock.calls[1]).toEqual([
        { _id: MESSAGE_ID },
        { $set: { upCount: 4, downCount: 2 } },
      ]);
    });
  });

  describe('findByUser', () => {
    it('reads one member’s votes on the named messages', async () => {
      votes.find.mockReturnValueOnce(fakeQuery([{ _id: 'x', messageId: MESSAGE_ID, value: -1 }]));

      await expect(BoardVoteRepository.findByUser(USER_ID, [MESSAGE_ID])).resolves.toEqual([
        { messageId: MESSAGE_ID, value: -1 },
      ]);
      expect(votes.find.mock.calls).toEqual([
        [
          { userId: USER_ID, messageId: { $in: [MESSAGE_ID] } },
          { messageId: 1, value: 1 },
        ],
      ]);
    });

    it('asks nothing for no messages', async () => {
      await expect(BoardVoteRepository.findByUser(USER_ID, [])).resolves.toEqual([]);
      expect(votes.find).not.toHaveBeenCalled();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      votes.find.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(BoardVoteRepository.findByUser(USER_ID, [MESSAGE_ID])).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('countByTopicSince', () => {
    it('counts the votes cast in each topic since a moment', async () => {
      votes.aggregate.mockResolvedValueOnce([{ _id: TOPIC_ID, count: 9 }]);

      await expect(BoardVoteRepository.countByTopicSince(SINCE)).resolves.toEqual([
        { topicId: TOPIC_ID, count: 9 },
      ]);
      expect(votes.aggregate.mock.calls).toEqual([
        [
          [
            { $match: { createdAt: { $gte: SINCE } } },
            { $group: { _id: '$topicId', count: { $sum: 1 } } },
          ],
        ],
      ]);
    });
  });
});
