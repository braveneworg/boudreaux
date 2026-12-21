/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import {
  answeredYes,
  boardAttachmentCleanup,
  takeBackUnlessPublic,
} from './board-attachment-cleanup';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findById: vi.fn() },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return { canSeeBoardMessage, BoardMessageRepository: { findById: vi.fn() } };
});
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { unpublish: vi.fn() },
}));

const KEYS = ['copies/u1/a1/copy.mp3'];
const draft = boardAttachmentRecord({ id: 'a1', messageId: null });
const posted = boardAttachmentRecord({ id: 'a1', messageId: 'm1' });

const findAttachment = vi.mocked(BoardAttachmentRepository.findById);
const findMessage = vi.mocked(BoardMessageRepository.findById);
const unpublish = vi.mocked(attachmentStore.unpublish);
const logged = vi.mocked(loggers.board.error);

beforeEach(() => {
  findAttachment.mockReset();
  findMessage.mockReset();
  unpublish.mockReset().mockResolvedValue(undefined);
});

describe('boardAttachmentCleanup', () => {
  it('runs the work', async () => {
    const work = vi.fn(async () => undefined);

    await boardAttachmentCleanup(work, 'tidying');

    expect(work).toHaveBeenCalledTimes(1);
  });

  it('never fails what it follows, and logs what went wrong', async () => {
    const work = vi.fn(async () => Promise.reject(new Error('storage is down')));

    await expect(boardAttachmentCleanup(work, 'tidying')).resolves.toBeUndefined();
    expect(logged.mock.calls).toEqual([
      ['[board attachments] tidying failed', { error: 'storage is down' }],
    ]);
  });
});

describe('answeredYes', () => {
  it.each([true, false])('answers %s as the check does', async (answer) => {
    await expect(answeredYes(async () => answer, 'checking')).resolves.toBe(answer);
  });

  it('answers no, and logs, when the check could not be made', async () => {
    const check = async (): Promise<boolean> => Promise.reject(new Error('database is down'));

    await expect(answeredYes(check, 'checking')).resolves.toBe(false);
    expect(logged.mock.calls).toEqual([
      ['[board attachments] checking failed', { error: 'database is down' }],
    ]);
  });
});

describe('takeBackUnlessPublic', () => {
  it('leaves the files of an attachment whose message anyone can see', async () => {
    findAttachment.mockResolvedValueOnce(posted);
    findMessage.mockResolvedValueOnce(boardMessageRecord('m1'));

    await takeBackUnlessPublic('a1', KEYS);

    expect(unpublish).not.toHaveBeenCalled();
  });

  it('reads the attachment afresh, and the message it is on now', async () => {
    findAttachment.mockResolvedValueOnce(posted);
    findMessage.mockResolvedValueOnce(boardMessageRecord('m1'));

    await takeBackUnlessPublic('a1', KEYS);

    expect([findAttachment.mock.calls, findMessage.mock.calls]).toEqual([[['a1']], [['m1']]]);
  });

  it.each([
    ['is still a draft', draft, null],
    ['is gone', null, null],
    ['is on a message that is gone', posted, null],
    ['is on a held message', posted, boardMessageRecord('m1', { status: 'HELD' })],
    ['is on a hidden message', posted, boardMessageRecord('m1', { hiddenAt: new Date(0) })],
  ])('takes the files back off the CDN when the attachment %s', async (_what, row, message) => {
    findAttachment.mockResolvedValueOnce(row);
    findMessage.mockResolvedValueOnce(message);

    await takeBackUnlessPublic('a1', KEYS);

    expect(unpublish.mock.calls).toEqual([[KEYS]]);
  });

  it('takes the files back when whether the message is public cannot be read', async () => {
    findAttachment.mockRejectedValueOnce(new Error('database is down'));

    await takeBackUnlessPublic('a1', KEYS);

    expect(unpublish.mock.calls).toEqual([[KEYS]]);
  });

  it('never fails what it follows when the files could not be taken back', async () => {
    findAttachment.mockResolvedValueOnce(draft);
    unpublish.mockRejectedValueOnce(new Error('storage is down'));

    await expect(takeBackUnlessPublic('a1', KEYS)).resolves.toBeUndefined();
  });
});
