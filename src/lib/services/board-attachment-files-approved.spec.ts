/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

import type { Mock } from 'vitest';

// A moderator approves a held message that carries an attachment. A removal
// is in `board-attachment-files-removed.spec.ts`. The repositories, the file
// store and the logger are stood in for, and nothing of the board's own.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-picture-repository', () => ({
  // No message here holds a picture; those that do are in `board-picture-files.spec.ts`.
  BoardPictureRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []), findById: vi.fn() },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', () => ({
  BoardMessageRepository: { findById: vi.fn() },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    publicUrl: vi.fn((key: string) => `https://cdn.example/media/${key}`),
  },
}));

const USER_ID = 'a'.repeat(24);
const KEYS = [`copies/${USER_ID}/one/copy.mp3`];
const BOARD_ADDRESS = '/api/board/attachments/one/file?part=copy';
const one = boardAttachmentRecord({
  id: 'one',
  messageId: 'm-one',
  copyKey: KEYS[0],
  reencodeStatus: 'succeeded',
});
const approved = boardMessageRecord('m-one');
const stillHeld = boardMessageRecord('m-one', { status: 'HELD' });
const removed = boardMessageRecord('m-one', { status: 'REMOVED' });

const repository = vi.mocked(BoardAttachmentRepository);
const findMessage = vi.mocked(BoardMessageRepository.findById);
const store = vi.mocked(attachmentStore);
const logged = vi.mocked(loggers.board.error);

const approves = (): Mock<() => Promise<BoardMessageWithAuthorRecord>> =>
  vi.fn(async () => approved);
/** The write of an approval that found the message decided already. */
const tooLate = async (): Promise<null> => null;

beforeEach(() => {
  repository.findByMessageIds.mockReset().mockResolvedValue([one]);
  // What a take-back reads afresh: the attachment, on its message.
  repository.findById.mockReset().mockResolvedValue(one);
  findMessage.mockReset();
});

describe('BoardAttachmentFiles.messageApproved', () => {
  it('reads the attachment the message was posted with', async () => {
    await BoardAttachmentFiles.messageApproved('m-one', approves());

    expect(repository.findByMessageIds.mock.calls).toEqual([[['m-one']]]);
  });

  it('puts the files on the CDN before the approval is written', async () => {
    const approve = approves();

    await BoardAttachmentFiles.messageApproved('m-one', approve);

    expect(store.publish.mock.calls).toEqual([[KEYS]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      approve.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('answers what the approval wrote, played from the CDN, and leaves the files there', async () => {
    const decided = await BoardAttachmentFiles.messageApproved('m-one', approves());

    expect(decided.message).toBe(approved);
    expect([decided.attachment?.url, store.unpublish.mock.calls]).toEqual([
      `https://cdn.example/media/${KEYS[0]}`,
      [],
    ]);
  });

  it('shows nothing for an attachment with no re-encoded copy', async () => {
    repository.findByMessageIds.mockResolvedValueOnce([{ ...one, copyKey: null }]);

    const decided = await BoardAttachmentFiles.messageApproved('m-one', approves());

    expect(decided.attachment).toBeNull();
  });

  it('writes no approval when the files could not be published', async () => {
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));
    const approve = approves();

    await expect(BoardAttachmentFiles.messageApproved('m-one', approve)).rejects.toThrow(
      'S3 is down'
    );
    expect(approve).not.toHaveBeenCalled();
  });

  it.each([
    ['is still held', stillHeld],
    ['a moderator removed', removed],
    ['is gone', null],
  ])(
    'takes the files back when the approval was not written and the message %s',
    async (_state, now) => {
      findMessage.mockResolvedValueOnce(now);

      await expect(BoardAttachmentFiles.messageApproved('m-one', tooLate)).resolves.toEqual({
        message: null,
        attachment: null,
        pictures: [],
      });
      expect(store.unpublish.mock.calls).toEqual([[KEYS]]);
    }
  );

  it('leaves the files where another moderator’s approval put them', async () => {
    findMessage.mockResolvedValueOnce(approved);

    await BoardAttachmentFiles.messageApproved('m-one', tooLate);

    expect([store.unpublish.mock.calls, logged.mock.calls]).toEqual([[], []]);
  });

  it('takes the files back when the approved message is hidden with its author, and plays it from the board address', async () => {
    const hidden = { ...approved, hiddenAt: new Date(0) };
    findMessage.mockResolvedValueOnce(hidden);

    const decided = await BoardAttachmentFiles.messageApproved('m-one', async () => hidden);

    expect([store.unpublish.mock.calls, decided.attachment?.url]).toEqual([
      [[KEYS]],
      BOARD_ADDRESS,
    ]);
  });

  it('takes the files back when the approval failed, and fails with why', async () => {
    findMessage.mockResolvedValueOnce(stillHeld);

    await expect(
      BoardAttachmentFiles.messageApproved('m-one', async () => {
        throw new Error('database down');
      })
    ).rejects.toThrow('database down');
    expect(store.unpublish.mock.calls).toEqual([[KEYS]]);
  });

  it('answers what the approval wrote even when the files could not be taken back', async () => {
    findMessage.mockResolvedValueOnce(null);
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardAttachmentFiles.messageApproved('m-one', tooLate)).resolves.toEqual({
      message: null,
      attachment: null,
      pictures: [],
    });
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking back an attachment’s files failed', { error: 'S3 is down' }],
    ]);
  });

  it('just runs the approval of a message with no attachment', async () => {
    repository.findByMessageIds.mockResolvedValueOnce([]);

    const decided = await BoardAttachmentFiles.messageApproved('m-one', approves());

    expect(decided.message).toBe(approved);
    expect([decided.attachment, store.publish.mock.calls]).toEqual([null, []]);
  });
});
