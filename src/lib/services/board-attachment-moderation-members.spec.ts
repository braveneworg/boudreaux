/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardAttachmentRecord, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import {
  withBoardAttachmentsRepublished,
  withdrawBoardAttachmentsOf,
} from './board-attachment-moderation';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
  },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn() },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardMessageFilter>(
    '@/lib/repositories/_internal/board-message-filter'
  );

  return { canSeeBoardMessage, BoardMessageRepository: { findById: vi.fn() } };
});
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
  },
}));

const USER_ID = 'a'.repeat(24);
const keysOf = (id: string): string[] => [`copies/${USER_ID}/${id}/copy.mp3`];
const posted = (id: string) =>
  boardAttachmentRecord({
    id,
    messageId: `m-${id}`,
    copyKey: keysOf(id)[0],
    uploadKey: `uploads/${USER_ID}/${id}-upload`,
    reencodeStatus: 'succeeded',
  });
const one = posted('one');
const two = posted('two');

const repository = vi.mocked(BoardAttachmentRepository);
const findMember = vi.mocked(BoardMemberRepository.findByUserId);
const store = vi.mocked(attachmentStore);

beforeEach(() => {
  // After a restore that failed: the member is still removed from the board.
  findMember.mockReset().mockResolvedValue(boardMemberRecord({ removedAt: new Date(0) }));
});

describe('withdrawBoardAttachmentsOf', () => {
  it('takes the files of every approved message of the member’s off the CDN', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one, two]);

    await withdrawBoardAttachmentsOf(USER_ID);

    expect(store.unpublish.mock.calls).toEqual([[[...keysOf('one'), ...keysOf('two')]]]);
  });

  it('never fails the removal it follows', async () => {
    repository.findApprovedByAuthor.mockRejectedValueOnce(new Error('down'));

    await expect(withdrawBoardAttachmentsOf(USER_ID)).resolves.toBeUndefined();
  });
});

describe('withBoardAttachmentsRepublished', () => {
  it('puts the member’s files back on the CDN before the work that shows their messages', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one, two]);
    const restore = vi.fn(async () => undefined);

    await withBoardAttachmentsRepublished(USER_ID, restore);

    expect(store.publish.mock.calls).toEqual([[[...keysOf('one'), ...keysOf('two')]]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      restore.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('does none of the work when the files could not be put back', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one]);
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));
    const restore = vi.fn(async () => undefined);

    await expect(withBoardAttachmentsRepublished(USER_ID, restore)).rejects.toThrow('S3 is down');
    expect(restore).not.toHaveBeenCalled();
  });

  const failing = async (): Promise<void> => {
    throw new Error('database down');
  };

  it('takes the files off again when the work failed, and fails with why', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one]);

    await expect(withBoardAttachmentsRepublished(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
  });

  it('leaves the files of a member who is back all the same, when only what followed failed', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one]);
    findMember.mockResolvedValueOnce(boardMemberRecord({ removedAt: null }));

    await expect(withBoardAttachmentsRepublished(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect(store.unpublish).not.toHaveBeenCalled();
  });

  it.each([
    ['has no member row', async () => null],
    ['cannot be read', async () => Promise.reject(new Error('down'))],
  ])('takes the files off when the member %s after the work failed', async (_what, read) => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one]);
    findMember.mockImplementationOnce(read);

    await expect(withBoardAttachmentsRepublished(USER_ID, failing)).rejects.toThrow(
      'database down'
    );
    expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
  });
});
