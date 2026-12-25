/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { loggers } from '@/lib/utils/logger';
import { boardAttachmentRecord, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { boardReencodeJob } from './board-reencode-job';

// What becomes of a draft when its re-encode settles: the outcome is
// written, and then a draft whose holder can no longer attach is discarded,
// and a row its member removed meanwhile, marked discarded, is deleted.
// Only the repositories and the file store are stood in for.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftById: vi.fn(async () => null),
    removeDraft: vi.fn(async () => true),
    findDiscardedById: vi.fn(async () => null),
    removeDiscarded: vi.fn(async () => true),
    recordReencodeFailed: vi.fn(async () => undefined),
  },
}));
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn(async () => null) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { bucket: vi.fn(() => 'private-bucket'), deletePrivate: vi.fn() },
}));

const ATTACHMENT_ID = 'a'.repeat(24);
const AUTHOR_ID = 'b'.repeat(24);
const UPLOAD_KEY = `uploads/${AUTHOR_ID}/11111111-2222-3333`;
const COPY_KEY = `copies/${AUTHOR_ID}/${ATTACHMENT_ID}/copy.mp3`;
const AT = new Date('2026-12-10T00:00:00.000Z');

const upload = { id: ATTACHMENT_ID, authorId: AUTHOR_ID, uploadKey: UPLOAD_KEY };
const failed = boardAttachmentRecord({
  ...upload,
  reencodeStatus: 'failed',
  reencodeError: 'too-long',
});
const ready = boardAttachmentRecord({ ...upload, copyKey: COPY_KEY, reencodeStatus: 'succeeded' });

const repository = vi.mocked(BoardAttachmentRepository);
// A failure in what follows a write is logged, not thrown: the log is where it would show.
const logError = vi.mocked(loggers.board.error);
const findUser = vi.mocked(UserRepository.findById);
const store = vi.mocked(attachmentStore);

/** Stand in for the settled draft, and for its holder's member row as it is stored now. */
const settled = (draft: typeof ready, member: BoardMemberRecord = boardMemberRecord()): void => {
  repository.findDraftById.mockResolvedValueOnce(draft);
  // Safe: the rule for who can attach reads the id, the username and the role.
  findUser.mockResolvedValueOnce({ id: AUTHOR_ID, username: 'fan', role: 'user' } as never);
  vi.mocked(BoardMemberRepository.findByUserId).mockResolvedValueOnce(member);
};

const OUTCOMES = [
  {
    outcome: 'failed',
    draft: failed,
    settle: () => boardReencodeJob.recordFailed(ATTACHMENT_ID, 'too-long'),
    files: [UPLOAD_KEY],
  },
  {
    outcome: 'succeeded',
    draft: ready,
    settle: () => boardReencodeJob.recordSucceeded(ATTACHMENT_ID, undefined),
    files: [COPY_KEY, UPLOAD_KEY],
  },
];

describe('a draft whose re-encode settles', () => {
  it.each(OUTCOMES)(
    'is discarded with its files when it $outcome and its holder can no longer attach',
    async ({ draft, settle, files }) => {
      settled(draft);

      await settle();

      expect([
        repository.findDraftById.mock.calls,
        findUser.mock.calls,
        repository.removeDraft.mock.calls,
        store.deletePrivate.mock.calls,
      ]).toEqual([[[ATTACHMENT_ID]], [[AUTHOR_ID]], [[ATTACHMENT_ID]], [[files]]]);
    }
  );

  it('is read only once its failure is recorded', async () => {
    settled(failed);

    await boardReencodeJob.recordFailed(ATTACHMENT_ID, 'too-long');

    expect(repository.recordReencodeFailed.mock.calls).toEqual([[ATTACHMENT_ID, 'too-long']]);
    expect(repository.recordReencodeFailed.mock.invocationCallOrder[0]).toBeLessThan(
      repository.findDraftById.mock.invocationCallOrder[0] ?? 0
    );
  });

  it.each(OUTCOMES)(
    'stays when it $outcome and its holder can still attach',
    async ({ draft, settle }) => {
      settled(draft, boardMemberRecord({ attachAllowedAt: AT, attachAllowedBy: 'u9' }));

      await settle();

      expect(repository.removeDraft).not.toHaveBeenCalled();
    }
  );

  // What a message carries is no draft and is not marked: both reads answer
  // nothing, and each is asked.
  it.each(OUTCOMES)(
    'is left alone, and fails at nothing, when it $outcome on a message that claimed it first',
    async ({ settle }) => {
      await settle();

      expect([
        findUser.mock.calls,
        repository.removeDraft.mock.calls,
        logError.mock.calls,
        repository.findDiscardedById.mock.calls,
        repository.removeDiscarded.mock.calls,
      ]).toEqual([[], [], [], [[ATTACHMENT_ID]], []]);
    }
  );

  it('keeps its files when a message claimed it between the read and the delete', async () => {
    settled(ready);
    repository.removeDraft.mockResolvedValueOnce(false);

    await boardReencodeJob.recordSucceeded(ATTACHMENT_ID, undefined);

    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  // A marked row is no draft, so the read of the draft answers nothing and
  // its holder is never asked about: whether they can still attach or not,
  // the row is deleted, once.
  it.each(OUTCOMES)(
    'deletes a row marked discarded, with its files, when its re-encode $outcome',
    async ({ draft, settle, files }) => {
      repository.findDiscardedById.mockResolvedValueOnce({ ...draft, discardedAt: AT });

      await settle();

      expect([
        repository.findDiscardedById.mock.calls,
        repository.removeDiscarded.mock.calls,
        store.deletePrivate.mock.calls,
        findUser.mock.calls,
        repository.removeDraft.mock.calls,
        logError.mock.calls,
      ]).toEqual([[[ATTACHMENT_ID]], [[ATTACHMENT_ID]], [[files]], [], [], []]);
    }
  );

  it('deletes no file of a marked row that the removal which marked it deleted first', async () => {
    repository.findDiscardedById.mockResolvedValueOnce({ ...ready, discardedAt: AT });
    repository.removeDiscarded.mockResolvedValueOnce(false);

    await boardReencodeJob.recordSucceeded(ATTACHMENT_ID, undefined);

    expect([store.deletePrivate.mock.calls, logError.mock.calls]).toEqual([[], []]);
  });

  it('still settles when the draft could not be read after', async () => {
    repository.findDraftById.mockRejectedValueOnce(new Error('down'));

    await expect(boardReencodeJob.recordFailed(ATTACHMENT_ID, 'too-long')).resolves.toBeUndefined();
    expect(repository.recordReencodeFailed.mock.calls).toEqual([[ATTACHMENT_ID, 'too-long']]);
  });

  it('fails, and discards nothing, when the failure could not be recorded', async () => {
    repository.recordReencodeFailed.mockRejectedValueOnce(new Error('down'));

    await expect(boardReencodeJob.recordFailed(ATTACHMENT_ID, 'too-long')).rejects.toThrow('down');
    expect(repository.findDraftById).not.toHaveBeenCalled();
  });
});
