/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { loggers } from '@/lib/utils/logger';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';

// A member removes their draft, through the module's interface. One whose
// re-encode has settled is deleted with its files. One still re-encoding is
// marked discarded, and its files are left to the settle step
// (`board-reencode-job-settle.spec.ts`). Only the repository and the file
// store are stood in for.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftOf: vi.fn(),
    removeDraft: vi.fn(async () => true),
    markDraftDiscarded: vi.fn(async () => true),
    findDiscardedById: vi.fn(),
    removeDiscarded: vi.fn(async () => true),
  },
}));
vi.mock('@/lib/repositories/user-repository', () => ({ UserRepository: {} }));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { deletePrivate: vi.fn(async () => undefined) },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const STARTED = new Date('2026-12-19T09:00:00.000Z');
const NOW = new Date(STARTED.getTime() + 1000);
const COPY_PREFIX = `copies/${USER_ID}/${ATTACHMENT_ID}/`;

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const NOT_FOUND = { code: 'NOT_FOUND', message: 'Attachment not found.' };

const draft = boardAttachmentRecord({ id: ATTACHMENT_ID, authorId: USER_ID });
const ready = {
  ...draft,
  kind: 'VIDEO' as const,
  copyKey: `${COPY_PREFIX}copy.mp4`,
  cardKey: `${COPY_PREFIX}card.webp`,
  posterKey: `${COPY_PREFIX}poster.jpg`,
  reencodeStatus: 'succeeded',
};
const failed = { ...draft, reencodeStatus: 'failed', reencodeError: 'too-long' };
const inFlight = { ...draft, reencodeStatus: 'processing', reencodeStartedAt: STARTED };
const READY_FILES = [ready.copyKey, ready.cardKey, ready.posterKey, ready.uploadKey];

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);
// A failure in what follows a write is logged, not thrown: the log is where it would show.
const logError = vi.mocked(loggers.board.error);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BoardAttachmentService.removeDraft, for a draft whose re-encode has settled', () => {
  it('removes the draft the member holds, then every file it has', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);

    await BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID);

    expect([
      repository.findDraftOf.mock.calls,
      repository.removeDraft.mock.calls,
      store.deletePrivate.mock.calls,
      repository.markDraftDiscarded.mock.calls,
    ]).toEqual([[[USER_ID]], [[ATTACHMENT_ID]], [[READY_FILES]], []]);
  });

  it('lets a member removed from the board clear the draft they left', async () => {
    repository.findDraftOf.mockResolvedValueOnce(failed);

    await BoardAttachmentService.removeDraft(
      { ...MEMBER, isRemoved: true, attaches: 'never' },
      ATTACHMENT_ID
    );

    expect(repository.removeDraft.mock.calls).toEqual([[ATTACHMENT_ID]]);
  });

  // Someone else's draft, an attachment a message carries and a row marked
  // discarded are not what the member holds: the repository's one definition
  // of a draft leaves them out, which the contract specs prove.
  it.each([
    ['a member who holds no draft', null],
    ['an attachment that is not the draft they hold', { ...draft, id: 'e'.repeat(24) }],
  ])('finds nothing to remove for %s', async (_what, held) => {
    repository.findDraftOf.mockResolvedValueOnce(held);

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual(NOT_FOUND);
    expect([repository.removeDraft.mock.calls, repository.markDraftDiscarded.mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('finds nothing to remove, and deletes no file, once a message claimed the draft', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);
    repository.removeDraft.mockResolvedValueOnce(false);

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual(NOT_FOUND);
    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  it('removes the draft even when its files could not be deleted', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);
    store.deletePrivate.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(
      BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID)
    ).resolves.toBeUndefined();
  });
});

describe('BoardAttachmentService.removeDraft, for a draft still re-encoding', () => {
  it('marks it discarded, and deletes neither the row nor a file under the re-encode', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);
    repository.findDiscardedById.mockResolvedValueOnce({ ...inFlight, discardedAt: NOW });

    await expect(
      BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID)
    ).resolves.toBeUndefined();

    expect([
      repository.markDraftDiscarded.mock.calls,
      repository.findDiscardedById.mock.calls,
      repository.removeDraft.mock.calls,
      repository.removeDiscarded.mock.calls,
      store.deletePrivate.mock.calls,
      logError.mock.calls,
    ]).toEqual([[[ATTACHMENT_ID, NOW]], [[ATTACHMENT_ID]], [], [], [], []]);
  });

  it('finds nothing to remove once a message claimed it, or it is gone, before the mark', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);
    repository.markDraftDiscarded.mockResolvedValueOnce(false);

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual(NOT_FOUND);
    expect([
      repository.findDiscardedById.mock.calls,
      repository.removeDiscarded.mock.calls,
      store.deletePrivate.mock.calls,
    ]).toEqual([[], [], []]);
  });

  // The settle step read the draft before it was marked, and kept it. The
  // files are all written now, and they are the ones stored since the read
  // this removal began with.
  it('deletes it with the files just written when its re-encode settled before the mark', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);
    repository.findDiscardedById.mockResolvedValueOnce({ ...ready, discardedAt: NOW });

    await BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID);

    expect([
      repository.removeDiscarded.mock.calls,
      store.deletePrivate.mock.calls,
      repository.removeDraft.mock.calls,
    ]).toEqual([[[ATTACHMENT_ID]], [[READY_FILES]], []]);
  });

  it('deletes no file when the settle step deleted the marked row first', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);
    repository.findDiscardedById.mockResolvedValueOnce({ ...ready, discardedAt: NOW });
    repository.removeDiscarded.mockResolvedValueOnce(false);

    await BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID);

    expect([store.deletePrivate.mock.calls, logError.mock.calls]).toEqual([[], []]);
  });

  it('is removed all the same when the marked row could not be read after', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);
    repository.findDiscardedById.mockRejectedValueOnce(new Error('down'));

    await expect(
      BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID)
    ).resolves.toBeUndefined();
    expect(logError.mock.calls).toEqual([
      [
        '[board attachments] deleting a discarded row whose re-encode had settled failed',
        { error: 'down' },
      ],
    ]);
  });
});
