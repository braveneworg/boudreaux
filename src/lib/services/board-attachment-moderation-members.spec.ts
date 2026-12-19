/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardWhere from '@/lib/repositories/_internal/board-where';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardAttachmentRecord } from '@/test-utils/board-record-fixtures';

import {
  discardBoardDraftOf,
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
    findDraftOf: vi.fn(async () => null),
    remove: vi.fn(),
  },
}));
// The repository is stubbed; the rule for who may see a message is the real one.
vi.mock('@/lib/repositories/board-message-repository', async () => {
  const { canSeeBoardMessage } = await vi.importActual<typeof BoardWhere>(
    '@/lib/repositories/_internal/board-where'
  );

  return { canSeeBoardMessage, BoardMessageRepository: { findById: vi.fn() } };
});
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    deletePrivate: vi.fn(async () => undefined),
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
const store = vi.mocked(attachmentStore);

describe('discardBoardDraftOf', () => {
  it('discards the draft a member holds', async () => {
    repository.findDraftOf.mockResolvedValueOnce({ ...one, messageId: null });

    await discardBoardDraftOf(USER_ID);

    expect([repository.findDraftOf.mock.calls, repository.remove.mock.calls]).toEqual([
      [[USER_ID]],
      [['one']],
    ]);
  });

  it('does nothing for a member who holds none', async () => {
    await discardBoardDraftOf(USER_ID);

    expect(repository.remove).not.toHaveBeenCalled();
  });

  it('never fails what it follows when the draft could not be read', async () => {
    repository.findDraftOf.mockRejectedValueOnce(new Error('down'));

    await expect(discardBoardDraftOf(USER_ID)).resolves.toBeUndefined();
  });
});

describe('withdrawBoardAttachmentsOf', () => {
  it('takes the files of every approved message of the member’s off the CDN', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one, two]);

    await withdrawBoardAttachmentsOf(USER_ID);

    expect(store.unpublish.mock.calls).toEqual([[[...keysOf('one'), ...keysOf('two')]]]);
  });

  it('discards the draft the member holds', async () => {
    repository.findDraftOf.mockResolvedValueOnce({ ...one, messageId: null });

    await withdrawBoardAttachmentsOf(USER_ID);

    expect(repository.remove.mock.calls).toEqual([['one']]);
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

  it('takes the files off again when the work failed, and fails with why', async () => {
    repository.findApprovedByAuthor.mockResolvedValueOnce([one]);

    await expect(
      withBoardAttachmentsRepublished(USER_ID, async () => {
        throw new Error('database down');
      })
    ).rejects.toThrow('database down');
    expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
  });
});
