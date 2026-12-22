/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as BoardMessageFilter from '@/lib/repositories/_internal/board-message-filter';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { boardAttachmentRecord, boardMessageRecord } from '@/test-utils/board-record-fixtures';

import {
  boardAttachmentOf,
  discardBoardAttachment,
  withBoardAttachmentPublished,
} from './board-attachment-moderation';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findByMessageIds: vi.fn(async () => []),
    findApprovedByAuthor: vi.fn(async () => []),
    findById: vi.fn(),
    remove: vi.fn(),
  },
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

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

beforeEach(() => {
  // What a take-back reads afresh: the attachment, on its message.
  repository.findById.mockReset().mockResolvedValue(one);
});

describe('boardAttachmentOf', () => {
  it('finds the attachment a message was posted with', async () => {
    repository.findByMessageIds.mockResolvedValueOnce([one]);

    await expect(boardAttachmentOf('m-one')).resolves.toBe(one);
    expect(repository.findByMessageIds.mock.calls).toEqual([[['m-one']]]);
  });

  it('answers null for a message with none', async () => {
    await expect(boardAttachmentOf('m-one')).resolves.toBeNull();
  });
});

describe('withBoardAttachmentPublished', () => {
  const approved = boardMessageRecord('m-one');
  const approves = () => vi.fn(async () => approved);

  it('puts the files on the CDN before the approval is written', async () => {
    const approve = approves();

    await withBoardAttachmentPublished(one, approve);

    expect(store.publish.mock.calls).toEqual([[keysOf('one')]]);
    expect(store.publish.mock.invocationCallOrder[0]).toBeLessThan(
      approve.mock.invocationCallOrder[0] ?? 0
    );
  });

  it('answers what the approval wrote, and leaves the files of a public message', async () => {
    await expect(withBoardAttachmentPublished(one, approves())).resolves.toBe(approved);
    expect(store.unpublish).not.toHaveBeenCalled();
  });

  it('writes no approval when the files could not be published', async () => {
    store.publish.mockRejectedValueOnce(new Error('S3 is down'));
    const approve = approves();

    await expect(withBoardAttachmentPublished(one, approve)).rejects.toThrow('S3 is down');
    expect(approve).not.toHaveBeenCalled();
  });

  it.each([
    ['is still held', boardMessageRecord('m-one', { status: 'HELD' })],
    ['a moderator removed', boardMessageRecord('m-one', { status: 'REMOVED' })],
    ['is gone', null],
  ])(
    'takes the files back when the approval was not written and the message %s',
    async (_state, now) => {
      vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(now);

      await withBoardAttachmentPublished(one, async () => null);

      expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
    }
  );

  it('leaves the files where another moderator’s approval put them', async () => {
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(approved);

    await withBoardAttachmentPublished(one, async () => null);

    expect(store.unpublish).not.toHaveBeenCalled();
  });

  it('takes the files back when the approved message is hidden with its author', async () => {
    const hidden = { ...approved, hiddenAt: new Date(0) };
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(hidden);

    await withBoardAttachmentPublished(one, async () => hidden);

    expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
  });

  it('takes the files back when the approval failed, and fails with why', async () => {
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(
      boardMessageRecord('m-one', { status: 'HELD' })
    );

    await expect(
      withBoardAttachmentPublished(one, async () => {
        throw new Error('database down');
      })
    ).rejects.toThrow('database down');
    expect(store.unpublish.mock.calls).toEqual([[keysOf('one')]]);
  });

  it('answers what the approval wrote even when the files could not be taken back', async () => {
    vi.mocked(BoardMessageRepository.findById).mockResolvedValueOnce(null);
    store.unpublish.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(withBoardAttachmentPublished(one, async () => null)).resolves.toBeNull();
  });

  it('just runs the approval of a message with no attachment', async () => {
    await expect(withBoardAttachmentPublished(null, approves())).resolves.toBe(approved);
    expect(store.publish).not.toHaveBeenCalled();
  });
});

describe('discardBoardAttachment', () => {
  it('deletes the attachment, then its copies and the file it was uploaded as', async () => {
    await discardBoardAttachment(one);

    expect([repository.remove.mock.calls, store.deletePrivate.mock.calls]).toEqual([
      [['one']],
      [[[...keysOf('one'), one.uploadKey]]],
    ]);
  });

  it.each([
    [
      'the attachment could not be deleted',
      () => repository.remove.mockRejectedValueOnce(new Error('down')),
    ],
    [
      'its files could not be deleted',
      () => store.deletePrivate.mockRejectedValueOnce(new Error('down')),
    ],
  ])('never fails what it follows when %s', async (_what, arrange) => {
    arrange();

    await expect(discardBoardAttachment(one)).resolves.toBeUndefined();
  });

  it('keeps the files of an attachment it could not delete, which still points at them', async () => {
    repository.remove.mockRejectedValueOnce(new Error('down'));

    await discardBoardAttachment(one);

    expect(store.deletePrivate).not.toHaveBeenCalled();
  });
});
