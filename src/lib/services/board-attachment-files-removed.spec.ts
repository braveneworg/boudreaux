/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import { BoardAttachmentFiles } from './board-attachment-files';

import type { Mock } from 'vitest';

// A moderator removes a held message that carries an attachment. An
// approval is in `board-attachment-files-approved.spec.ts`. The
// repositories, the file store and the logger are stood in for, and nothing
// of the board's own.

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
  BoardAttachmentRepository: { findByMessageIds: vi.fn(async () => []), remove: vi.fn() },
}));
vi.mock('@/lib/repositories/board-message-repository', () => ({ BoardMessageRepository: {} }));
vi.mock('@/lib/repositories/board-member-repository', () => ({ BoardMemberRepository: {} }));
// A removal publishes nothing and takes nothing off the CDN: `publish` and
// `unpublish` are here so that a call to either would show.
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    publish: vi.fn(async () => undefined),
    unpublish: vi.fn(async () => undefined),
    deletePrivate: vi.fn(async () => undefined),
  },
}));

const USER_ID = 'a'.repeat(24);
const KEYS = [`copies/${USER_ID}/one/copy.mp3`];
const one = boardAttachmentRecord({
  id: 'one',
  messageId: 'm-one',
  copyKey: KEYS[0],
  uploadKey: `uploads/${USER_ID}/one-upload`,
  reencodeStatus: 'succeeded',
});
const removed = boardMessageRecord('m-one', { status: 'REMOVED' });

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);
const logged = vi.mocked(loggers.board.error);

const removes = (): Mock<() => Promise<BoardMessageWithAuthorRecord>> => vi.fn(async () => removed);
/** The write of a removal that found the message decided already. */
const tooLate = async (): Promise<null> => null;

beforeEach(() => {
  repository.findByMessageIds.mockReset().mockResolvedValue([one]);
});

describe('BoardAttachmentFiles.messageRemoved', () => {
  it('deletes the attachment, then its copies and the file it was uploaded as', async () => {
    const remove = removes();

    await expect(BoardAttachmentFiles.messageRemoved('m-one', remove)).resolves.toEqual({
      message: removed,
      attachment: null,
      pictures: [],
    });
    expect([repository.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([
      [['one']],
      [[[...KEYS, one.uploadKey]]],
    ]);
    expect([store.publish.mock.calls, store.unpublish.mock.calls]).toEqual([[], []]);
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(
      repository.remove.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('writes no removal when the message’s attachment could not be read', async () => {
    repository.findByMessageIds.mockRejectedValueOnce(new Error('database down'));
    const remove = removes();

    await expect(BoardAttachmentFiles.messageRemoved('m-one', remove)).rejects.toThrow(
      'database down'
    );
    expect(remove.mock.calls).toEqual([]);
  });

  it('keeps the attachment of a message someone else decided before the removal', async () => {
    await expect(BoardAttachmentFiles.messageRemoved('m-one', tooLate)).resolves.toEqual({
      message: null,
      attachment: null,
      pictures: [],
    });
    expect([repository.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });

  it('deletes nothing when the removal failed, and fails with why', async () => {
    await expect(
      BoardAttachmentFiles.messageRemoved('m-one', async () => {
        throw new Error('database down');
      })
    ).rejects.toThrow('database down');
    expect([repository.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });

  // An attachment that could not be deleted still points at its files, so
  // they are kept.
  it.each([
    [
      'the attachment could not be deleted, and keeps its files',
      () => repository.remove.mockRejectedValueOnce(new Error('down')),
      [],
    ],
    [
      'its files could not be deleted',
      () => store.deletePrivate.mockRejectedValueOnce(new Error('down')),
      [[[...KEYS, one.uploadKey]]],
    ],
  ])('never fails the removal it follows, and logs why, when %s', async (_what, arrange, asked) => {
    arrange();

    await expect(BoardAttachmentFiles.messageRemoved('m-one', removes())).resolves.toEqual({
      message: removed,
      attachment: null,
      pictures: [],
    });
    expect([store.deletePrivate.mock.calls, logged.mock.calls]).toEqual([
      asked,
      [['[board attachments] discarding an attachment failed', { error: 'down' }]],
    ]);
  });

  it('just runs the removal of a message with no attachment', async () => {
    repository.findByMessageIds.mockResolvedValueOnce([]);

    await expect(BoardAttachmentFiles.messageRemoved('m-one', removes())).resolves.toEqual({
      message: removed,
      attachment: null,
      pictures: [],
    });
    expect([repository.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([[], []]);
  });
});
