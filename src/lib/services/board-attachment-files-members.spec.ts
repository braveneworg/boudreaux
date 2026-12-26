/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

// A member removed from the board, and let back. The repositories, the file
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
  BoardAttachmentRepository: { findApprovedByAuthor: vi.fn(async () => []) },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
  },
}));

const USER_ID = 'a'.repeat(24);
const keysOf = (id: string): string[] => [`copies/${USER_ID}/${id}/copy.mp3`];
const posted = (id: string): BoardAttachmentRecord =>
  boardAttachmentRecord({
    id,
    messageId: `m-${id}`,
    copyKey: keysOf(id)[0],
    uploadKey: `uploads/${USER_ID}/${id}-upload`,
    reencodeStatus: 'succeeded',
  });
const one = posted('one');
const two = posted('two');

const { findApprovedByAuthor } = vi.mocked(BoardAttachmentRepository);
const findMember = vi.mocked(BoardMemberRepository.findByUserId);
const store = vi.mocked(attachmentStore);
const logged = vi.mocked(loggers.board.error);

const failing = async (): Promise<void> => {
  throw new Error('database down');
};

beforeEach(() => {
  // After a restore that failed: the member is still removed from the board.
  findMember.mockReset().mockResolvedValue(boardMemberRecord({ removedAt: new Date(0) }));
});

describe('BoardAttachmentFiles.memberRemoved', () => {
  it('takes the files of every approved message of the member’s off the CDN, once they are removed', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one, two]);
    const remove = vi.fn(async () => undefined);

    await BoardAttachmentFiles.memberRemoved(USER_ID, remove);

    expect([findApprovedByAuthor.mock.calls, store.unpublish.mock.calls]).toEqual([
      [[USER_ID]],
      [[[...keysOf('one'), ...keysOf('two')]]],
    ]);
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(
      findApprovedByAuthor.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('takes nothing off when the removal failed, and fails with why', async () => {
    await expect(BoardAttachmentFiles.memberRemoved(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect([findApprovedByAuthor.mock.calls, store.unpublish.mock.calls]).toEqual([[], []]);
  });

  it.each([
    [
      'their attachments could not be read',
      () => findApprovedByAuthor.mockRejectedValueOnce(new Error('down')),
    ],
    [
      'their files could not be taken off',
      () => store.unpublish.mockRejectedValueOnce(new Error('down')),
    ],
  ])('never fails the removal it follows, and logs why, when %s', async (_what, arrange) => {
    arrange();

    await expect(
      BoardAttachmentFiles.memberRemoved(USER_ID, async () => undefined)
    ).resolves.toBeUndefined();
    expect(logged.mock.calls).toEqual([
      ['[board attachments] taking a removed member’s files off the CDN failed', { error: 'down' }],
    ]);
  });
});

describe('BoardAttachmentFiles.memberLetBack', () => {
  it('puts the member’s files back on the CDN before the work that shows their messages', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one, two]);
    const restore = vi.fn(async () => undefined);

    await BoardAttachmentFiles.memberLetBack(USER_ID, restore);

    expect([findApprovedByAuthor.mock.calls, store.publish.mock.calls]).toEqual([
      [[USER_ID]],
      [[[...keysOf('one'), ...keysOf('two')]]],
    ]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      restore.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('leaves the files of a member it let back, and reads nothing again', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);

    await BoardAttachmentFiles.memberLetBack(USER_ID, async () => undefined);

    expect([store.unpublish.mock.calls, findMember.mock.calls]).toEqual([[], []]);
  });

  it('does none of the work when the files could not be put back', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));
    const restore = vi.fn(async () => undefined);

    await expect(BoardAttachmentFiles.memberLetBack(USER_ID, restore)).rejects.toThrow(
      'S3 is down'
    );
    expect(restore).not.toHaveBeenCalled();
  });

  it('takes the files off again when the work failed, and fails with why', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);

    await expect(BoardAttachmentFiles.memberLetBack(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect([store.unpublish.mock.calls, findMember.mock.calls]).toEqual([
      [[keysOf('one')]],
      [[USER_ID]],
    ]);
  });

  it('leaves the files of a member who is back all the same, when only what followed failed', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);
    findMember.mockResolvedValueOnce(boardMemberRecord({ removedAt: null }));

    await expect(BoardAttachmentFiles.memberLetBack(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect([store.unpublish.mock.calls, findMember.mock.calls, logged.mock.calls]).toEqual([
      [],
      [[USER_ID]],
      [],
    ]);
  });

  it.each([
    ['has no member row', async () => null, []],
    [
      'cannot be read',
      async () => Promise.reject(new Error('down')),
      [
        [
          '[board attachments] reading whether a member is back on the board failed',
          { error: 'down' },
        ],
      ],
    ],
  ])('takes the files off when the member %s after the work failed', async (_what, read, logs) => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);
    findMember.mockImplementationOnce(read);

    await expect(BoardAttachmentFiles.memberLetBack(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect([store.unpublish.mock.calls, logged.mock.calls]).toEqual([[[keysOf('one')]], logs]);
  });

  it('fails with why the work failed, and logs the files it could not take off again', async () => {
    findApprovedByAuthor.mockResolvedValueOnce([one]);
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(BoardAttachmentFiles.memberLetBack(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect(logged.mock.calls).toEqual([
      [
        '[board attachments] taking back a member’s files after a failed restore failed',
        { error: 'S3 is down' },
      ],
    ]);
  });
});
