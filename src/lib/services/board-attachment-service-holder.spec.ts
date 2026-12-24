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

import { BoardAttachmentService } from './board-attachment-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: {
    findDraftOf: vi.fn(async () => null),
    removeDraft: vi.fn(async () => true),
  },
}));
// The rule for who can attach is the real one (`BoardViewerService`), over
// the stored user and member row.
vi.mock('@/lib/repositories/board-member-repository', () => ({
  BoardMemberRepository: { findByUserId: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findById: vi.fn(async () => null) },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { deletePrivate: vi.fn(async () => undefined) },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const COPY_KEY = `copies/${USER_ID}/${ATTACHMENT_ID}/copy.mp3`;
const UPLOAD_KEY = `uploads/${USER_ID}/upload`;
const AT = new Date('2026-12-10T00:00:00.000Z');

const draft = boardAttachmentRecord({
  id: ATTACHMENT_ID,
  authorId: USER_ID,
  copyKey: COPY_KEY,
  uploadKey: UPLOAD_KEY,
  reencodeStatus: 'succeeded',
});
const inFlight = {
  ...draft,
  copyKey: null,
  reencodeStatus: 'processing',
  reencodeStartedAt: new Date(),
};
const allowed = { attachAllowedAt: AT, attachAllowedBy: 'u9' };

const repository = vi.mocked(BoardAttachmentRepository);
// A failure in what follows a write is logged, not thrown: the log is where it would show.
const logError = vi.mocked(loggers.board.error);
const findUser = vi.mocked(UserRepository.findById);
const findMember = vi.mocked(BoardMemberRepository.findByUserId);
const store = vi.mocked(attachmentStore);

/** Stand in for a holder of a draft, as their account and member row are stored now. */
const holds = (
  held: typeof draft,
  member: BoardMemberRecord | null = boardMemberRecord(),
  role = 'user'
): void => {
  repository.findDraftOf.mockResolvedValueOnce(held);
  findUser.mockResolvedValueOnce({ id: USER_ID, username: 'fan', role } as never);
  findMember.mockResolvedValueOnce(member);
};

describe('BoardAttachmentService.discardIfHolderCannotAttach', () => {
  it.each([
    // Stored the same whether their leave was taken back or they were
    // returned from moderator: a plain member no moderator lets attach.
    ['no moderator lets attach', boardMemberRecord()],
    [
      'removed from the board, whatever leave their row still shows',
      boardMemberRecord({ removedAt: AT, ...allowed }),
    ],
    ['with no member row', null],
  ])('discards the draft of a member %s', async (_standing, member) => {
    holds(draft, member);

    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect([
      repository.findDraftOf.mock.calls,
      findUser.mock.calls,
      findMember.mock.calls,
      repository.removeDraft.mock.calls,
      store.deletePrivate.mock.calls,
    ]).toEqual([
      [[USER_ID]],
      [[USER_ID]],
      [[USER_ID]],
      [[ATTACHMENT_ID]],
      [[[COPY_KEY, UPLOAD_KEY]]],
    ]);
  });

  it.each([
    ['a member a moderator let attach', boardMemberRecord(allowed), 'user'],
    [
      'a board moderator whose leave was taken back',
      boardMemberRecord({ role: 'MODERATOR' }),
      'user',
    ],
    ['an admin, who moderates by their site role', null, 'admin'],
  ])('keeps the draft of %s, who can still attach', async (_standing, member, role) => {
    holds(draft, member, role);

    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect(repository.removeDraft).not.toHaveBeenCalled();
  });

  it('discards the draft of an account that is no longer stored', async () => {
    repository.findDraftOf.mockResolvedValueOnce(draft);

    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect(repository.removeDraft.mock.calls).toEqual([[ATTACHMENT_ID]]);
  });

  it('deletes no file of a draft that a message claimed first', async () => {
    holds(draft);
    repository.removeDraft.mockResolvedValueOnce(false);

    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  it('leaves a draft that is still being processed, whose files are still being written', async () => {
    repository.findDraftOf.mockResolvedValueOnce(inFlight);

    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect([findUser.mock.calls, repository.removeDraft.mock.calls]).toEqual([[], []]);
  });

  it('reads no member for someone who holds no draft, and fails at nothing', async () => {
    await BoardAttachmentService.discardIfHolderCannotAttach(USER_ID);

    expect([findUser.mock.calls, repository.removeDraft.mock.calls, logError.mock.calls]).toEqual([
      [],
      [],
      [],
    ]);
  });

  it.each([
    ['the draft', () => repository.findDraftOf.mockRejectedValueOnce(new Error('down'))],
    [
      'the member',
      () => {
        repository.findDraftOf.mockResolvedValueOnce(draft);
        findUser.mockRejectedValueOnce(new Error('down'));
      },
    ],
  ])(
    'never fails what it follows, and discards nothing, when %s could not be read',
    async (_what, fails) => {
      fails();

      await expect(
        BoardAttachmentService.discardIfHolderCannotAttach(USER_ID)
      ).resolves.toBeUndefined();
      expect(repository.removeDraft).not.toHaveBeenCalled();
    }
  );
});
