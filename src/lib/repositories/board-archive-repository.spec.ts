/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_SERVER,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { BoardArchiveRepository } from './board-archive-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// What each write matches and stamps. What MongoDB makes of it is
// `board-archive.contract.spec.ts` and `board-archived-pick.contract.spec.ts`.

const TOPIC_ID = 'a'.repeat(24);
const MESSAGE_ID = 'b'.repeat(24);
const PARENT_ID = 'c'.repeat(24);
const MODERATOR = 'd'.repeat(24);
const AT = new Date('2026-12-26T09:00:00.000Z');
const STAMP = { $set: { archivedAt: AT, archivedBy: MODERATOR } };
const NO_STAMP = { $set: { archivedAt: null, archivedBy: null } };
const ARCHIVED = { archivedAt: { $ne: null } };
const TAG = { kind: 'tag', value: 'flexi' } as const;

const [topics, messages, picks] = [fakeModel(), fakeModel(), fakeModel()];

beforeEach(() => {
  useFakeModels({ boardTopic: topics, boardMessage: messages, boardArchivedPick: picks });
  for (const model of [topics, messages]) {
    model.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    model.updateMany.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    model.countDocuments.mockImplementation(() => fakeQuery(0));
  }
  messages.findOne.mockImplementation(() =>
    fakeQuery({ _id: MESSAGE_ID, topicId: TOPIC_ID, parentId: null })
  );
  messages.distinct.mockImplementation(() => fakeQuery([PARENT_ID]));
});

describe('BoardArchiveRepository, on a topic', () => {
  it('stamps one that is not archived, and every message in it', async () => {
    await expect(BoardArchiveRepository.archiveTopic(TOPIC_ID, MODERATOR, AT)).resolves.toBe(true);

    expect([topics.updateOne.mock.calls, messages.updateMany.mock.calls]).toEqual([
      [[{ _id: TOPIC_ID, archivedAt: null }, STAMP]],
      [[{ topicId: TOPIC_ID }, { $set: { topicArchivedAt: AT } }]],
    ]);
  });

  it('writes in one transaction', async () => {
    const writing = fakeQuery({ matchedCount: 1 });
    topics.updateOne.mockReturnValueOnce(writing);

    await BoardArchiveRepository.archiveTopic(TOPIC_ID, MODERATOR, AT);

    expect(writing.chain).toEqual([['session', FAKE_SESSION]]);
  });

  it('clears the stamps of an archived one', async () => {
    await expect(BoardArchiveRepository.restoreTopic(TOPIC_ID)).resolves.toBe(true);

    expect([topics.updateOne.mock.calls[0], messages.updateMany.mock.calls]).toEqual([
      [{ _id: TOPIC_ID, ...ARCHIVED }, NO_STAMP],
      [[{ topicId: TOPIC_ID }, { $set: { topicArchivedAt: null } }]],
    ]);
  });

  it.each([
    ['archive', () => BoardArchiveRepository.archiveTopic(TOPIC_ID, MODERATOR, AT)],
    ['restore', () => BoardArchiveRepository.restoreTopic(TOPIC_ID)],
  ])('leaves its messages alone when there was none to %s', async (_name, write) => {
    topics.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

    await expect(write()).resolves.toBe(false);
    expect(messages.updateMany).not.toHaveBeenCalled();
  });
});

describe('BoardArchiveRepository, on a message', () => {
  it('stamps one that is no description, and its replies', async () => {
    await expect(BoardArchiveRepository.archiveMessage(MESSAGE_ID, MODERATOR, AT)).resolves.toBe(
      true
    );

    expect([messages.updateOne.mock.calls[0], messages.updateMany.mock.calls]).toEqual([
      [{ _id: MESSAGE_ID, isDescription: { $ne: true }, archivedAt: null }, STAMP],
      [[{ parentId: MESSAGE_ID }, { $set: { threadArchivedAt: AT } }]],
    ]);
  });

  it('clears the stamps of an archived one', async () => {
    await expect(BoardArchiveRepository.restoreMessage(MESSAGE_ID)).resolves.toBe(true);

    expect([messages.updateOne.mock.calls[0], messages.updateMany.mock.calls]).toEqual([
      [{ _id: MESSAGE_ID, ...ARCHIVED }, NO_STAMP],
      [[{ parentId: MESSAGE_ID }, { $set: { threadArchivedAt: null } }]],
    ]);
  });

  it.each([
    ['archive', () => BoardArchiveRepository.archiveMessage(MESSAGE_ID, MODERATOR, AT)],
    ['restore', () => BoardArchiveRepository.restoreMessage(MESSAGE_ID)],
  ])('leaves its replies alone when there was none to %s', async (_name, write) => {
    messages.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));

    await expect(write()).resolves.toBe(false);
    expect(messages.updateMany).not.toHaveBeenCalled();
  });
});

describe('BoardArchiveRepository.findApprovedIn', () => {
  it.each([
    ['a topic', 'topic', { topicId: TOPIC_ID }],
    ['a message', 'message', { $or: [{ _id: TOPIC_ID }, { parentId: TOPIC_ID }] }],
  ] as const)(
    'reads the approved messages of %s, the oldest first',
    async (_what, kind, inside) => {
      const reading = fakeQuery([]);
      messages.find.mockReturnValueOnce(reading);

      await BoardArchiveRepository.findApprovedIn({ kind, id: TOPIC_ID });

      expect(messages.find.mock.calls[0]?.[0]).toEqual({ ...inside, status: 'APPROVED' });
      expect(reading.chain[0]).toEqual(['sort', { createdAt: 1, _id: 1 }]);
    }
  );
});

describe('BoardArchiveRepository, on a tag or category', () => {
  it('lists it with who archived it, and when', async () => {
    picks.create.mockResolvedValueOnce([]);

    await expect(BoardArchiveRepository.archivePick(TAG, MODERATOR, AT)).resolves.toBe(true);
    expect(picks.create.mock.calls).toEqual([
      [[{ ...TAG, archivedAt: AT, archivedBy: MODERATOR }]],
    ]);
  });

  it('answers that one listed already was not archived again', async () => {
    picks.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));

    await expect(BoardArchiveRepository.archivePick(TAG, MODERATOR, AT)).resolves.toBe(false);
  });

  it('fails as any other write does', async () => {
    picks.create.mockRejectedValueOnce(NO_SERVER);

    await expect(BoardArchiveRepository.archivePick(TAG, MODERATOR, AT)).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('answers what is listed', async () => {
    picks.find.mockReturnValueOnce(fakeQuery([]));

    await expect(BoardArchiveRepository.findArchivedPicks()).resolves.toEqual({
      tags: [],
      categories: [],
    });
  });
});
