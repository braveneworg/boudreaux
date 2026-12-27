/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { BoardDeletionRepository } from './board-deletion-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// What each delete matches. What MongoDB makes of it, the rows that go with
// what was deleted among them, is `board-deletion.contract.spec.ts`.

const TOPIC_ID = 'a'.repeat(24);
const MESSAGE_ID = 'b'.repeat(24);
const ADMIN = 'd'.repeat(24);
const AT = new Date('2026-12-26T09:00:00.000Z');

const [topics, messages, attachments] = [fakeModel(), fakeModel(), fakeModel()];
const [pictures, votes, picks] = [fakeModel(), fakeModel(), fakeModel()];

beforeEach(() => {
  useFakeModels({
    boardTopic: topics,
    boardMessage: messages,
    boardAttachment: attachments,
    boardPicture: pictures,
    boardVote: votes,
    boardArchivedPick: picks,
  });
  for (const model of [topics, messages, attachments, pictures, votes, picks]) {
    model.find.mockImplementation(() => fakeQuery([]));
    model.deleteMany.mockImplementation(() => fakeQuery({ deletedCount: 0 }));
    model.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    model.updateMany.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    model.countDocuments.mockImplementation(() => fakeQuery(0));
  }
  messages.distinct.mockImplementation(() => fakeQuery([MESSAGE_ID]));
  messages.findOne.mockImplementation(() =>
    fakeQuery({ _id: MESSAGE_ID, topicId: TOPIC_ID, parentId: null })
  );
});

describe('BoardDeletionRepository.deleteTopic', () => {
  it('answers the media its messages were posted with', async () => {
    topics.find.mockReturnValueOnce(fakeQuery([{ _id: TOPIC_ID }]));
    topics.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));
    attachments.find.mockReturnValueOnce(fakeQuery([{ _id: 'c'.repeat(24) }]));

    const media = await BoardDeletionRepository.deleteTopic(TOPIC_ID);

    expect(messages.distinct.mock.calls).toEqual([['_id', { topicId: TOPIC_ID }]]);
    expect(media).toMatchObject({ attachments: [{ id: 'c'.repeat(24) }], pictures: [] });
  });

  it('answers null when there is no such topic', async () => {
    await expect(BoardDeletionRepository.deleteTopic(TOPIC_ID)).resolves.toBeNull();
  });
});

describe('BoardDeletionRepository.deleteMessage', () => {
  const itself = { _id: MESSAGE_ID, isDescription: { $ne: true } };

  it('reads the media of the message and its replies, and answers it', async () => {
    messages.countDocuments.mockReturnValueOnce(fakeQuery(1));
    pictures.find.mockReturnValueOnce(fakeQuery([{ _id: 'e'.repeat(24) }]));

    const media = await BoardDeletionRepository.deleteMessage(MESSAGE_ID);

    expect(messages.distinct.mock.calls[0]).toEqual([
      '_id',
      { $or: [itself, { parentId: MESSAGE_ID }] },
    ]);
    expect(media).toMatchObject({ attachments: [], pictures: [{ id: 'e'.repeat(24) }] });
  });

  it('deletes nothing when there is no such message, or it is a description', async () => {
    await expect(BoardDeletionRepository.deleteMessage(MESSAGE_ID)).resolves.toBeNull();
    expect(messages.countDocuments.mock.calls).toEqual([[itself]]);
    expect(messages.deleteMany).not.toHaveBeenCalled();
  });
});

describe('BoardDeletionRepository.deletePick', () => {
  it.each([
    [
      'takes a tag off its topics',
      { kind: 'tag', value: 'flexi' },
      [{ tags: 'flexi' }, { $pull: { tags: 'flexi' } }],
    ],
    [
      'moves a category’s topics to General',
      { kind: 'category', value: 'TRADES' },
      [{ category: 'TRADES' }, { $set: { category: 'GENERAL' } }],
    ],
  ] as const)('%s, and lists it as deleted', async (_name, pick, write) => {
    const listing = fakeQuery({ matchedCount: 0 });
    picks.updateOne.mockReturnValueOnce(listing);

    await expect(BoardDeletionRepository.deletePick(pick, ADMIN, AT)).resolves.toBe(true);

    const stamp = { $set: { archivedAt: AT, archivedBy: ADMIN, deletedAt: AT } };
    expect([picks.updateOne.mock.calls, topics.updateMany.mock.calls]).toEqual([
      [[{ ...pick, deletedAt: null }, stamp, { upsert: true }]],
      [write],
    ]);
    expect(listing.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('touches no topic for one deleted already', async () => {
    picks.updateOne.mockReturnValueOnce(
      fakeQuery(null, Object.assign(new Error('dup'), { code: 11000 }))
    );

    await expect(
      BoardDeletionRepository.deletePick({ kind: 'tag', value: 'flexi' }, ADMIN, AT)
    ).resolves.toBe(false);
    expect(topics.updateMany).not.toHaveBeenCalled();
  });
});
