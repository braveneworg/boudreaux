/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import {
  BOARD_MEMBER_VIEWER,
  boardAttachmentRecord,
  boardFailureOf,
} from '@/test-utils/board-record-fixtures';

import { BoardAttachmentService } from './board-attachment-service';
import { boardReencodeJob } from './board-reencode-job';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { findDraftOf: vi.fn(), removeDraft: vi.fn(async () => true) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(async () => null) },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: { run: vi.fn() } }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { deletePrivate: vi.fn(async () => undefined) },
}));
vi.mock('./board-reencode-job', () => ({ boardReencodeJob: { kind: 'board-reencode' } }));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const STARTED = new Date('2026-12-19T09:00:00.000Z');
const COPY_PREFIX = `copies/${USER_ID}/${ATTACHMENT_ID}/`;

const MEMBER: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };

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

const repository = vi.mocked(BoardAttachmentRepository);
const store = vi.mocked(attachmentStore);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(STARTED.getTime() + 1000) });
});

afterEach(() => vi.useRealTimers());

describe('BoardAttachmentService.runReencode', () => {
  it('runs the attachment’s re-encode through the job runner', async () => {
    await BoardAttachmentService.runReencode(ATTACHMENT_ID);

    expect(vi.mocked(jobRunner.run).mock.calls).toEqual([
      [boardReencodeJob, ATTACHMENT_ID, undefined],
    ]);
  });
});

describe('BoardAttachmentService.removeDraft', () => {
  it('removes the draft the member holds, then every file it has', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);

    await BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID);

    expect([
      repository.findDraftOf.mock.calls,
      repository.removeDraft.mock.calls,
      store.deletePrivate.mock.calls,
    ]).toEqual([
      [[USER_ID]],
      [[ATTACHMENT_ID]],
      [[[ready.copyKey, ready.cardKey, ready.posterKey, ready.uploadKey]]],
    ]);
  });

  it('lets a member removed from the board clear the draft they left', async () => {
    repository.findDraftOf.mockResolvedValueOnce(failed);

    await BoardAttachmentService.removeDraft(
      { ...MEMBER, isRemoved: true, attaches: 'never' },
      ATTACHMENT_ID
    );

    expect(repository.removeDraft.mock.calls).toEqual([[ATTACHMENT_ID]]);
  });

  // Someone else's draft, and an attachment a message carries, are not what
  // the member holds: the repository's one definition of a draft leaves them
  // out, which `board-attachment-draft.contract.spec.ts` proves.
  it.each([
    ['a member who holds no draft', null],
    ['an attachment that is not the draft they hold', { ...draft, id: 'e'.repeat(24) }],
  ])('finds nothing to remove for %s', async (_what, held) => {
    repository.findDraftOf.mockResolvedValueOnce(held);

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual({ code: 'NOT_FOUND', message: 'Attachment not found.' });
    expect(repository.removeDraft).not.toHaveBeenCalled();
  });

  it('finds nothing to remove, and deletes no file, once a message claimed the draft', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);
    repository.removeDraft.mockResolvedValueOnce(false);

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual({ code: 'NOT_FOUND', message: 'Attachment not found.' });
    expect(store.deletePrivate).not.toHaveBeenCalled();
  });

  it('refuses while the draft is still processing', async () => {
    repository.findDraftOf.mockResolvedValueOnce({
      ...draft,
      reencodeStatus: 'processing',
      reencodeStartedAt: STARTED,
    });

    await expect(
      boardFailureOf(BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID))
    ).resolves.toEqual({
      code: 'INVALID_INPUT',
      message: 'This attachment is still processing. Remove it once it has finished.',
    });
    expect(repository.removeDraft).not.toHaveBeenCalled();
  });

  it('removes the draft even when its files could not be deleted', async () => {
    repository.findDraftOf.mockResolvedValueOnce(ready);
    store.deletePrivate.mockRejectedValueOnce(new Error('S3 is down'));

    await expect(
      BoardAttachmentService.removeDraft(MEMBER, ATTACHMENT_ID)
    ).resolves.toBeUndefined();
  });
});

describe('BoardAttachmentService.draft', () => {
  it('answers no draft for a member who holds none', async () => {
    repository.findDraftOf.mockResolvedValueOnce(null);

    await expect(BoardAttachmentService.draft(MEMBER)).resolves.toEqual({
      draft: null,
      agreed: false,
    });
  });

  it('says a member accepted the agreement only at its current version', async () => {
    repository.findDraftOf.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.mocked(UserRepository.findUploadAgreementVersion)
      .mockResolvedValueOnce(UPLOAD_AGREEMENT_VERSION)
      .mockResolvedValueOnce(UPLOAD_AGREEMENT_VERSION - 1);

    const states = [
      await BoardAttachmentService.draft(MEMBER),
      await BoardAttachmentService.draft(MEMBER),
    ];

    expect(states.map(({ agreed }) => agreed)).toEqual([true, false]);
  });

  it('shows a processing draft with its latest checkpoint', async () => {
    const at = STARTED.toISOString();
    repository.findDraftOf.mockResolvedValueOnce({
      ...draft,
      reencodeStatus: 'processing',
      reencodeStartedAt: STARTED,
      reencodeProgress: { stage: 'encoding', percent: 40, at },
    });

    const { draft: shown } = await BoardAttachmentService.draft(MEMBER);

    expect(shown).toEqual({
      id: ATTACHMENT_ID,
      kind: 'AUDIO',
      fileName: 'take.mp3',
      state: 'processing',
      error: null,
      progress: { stage: 'encoding', percent: 40, at },
    });
  });

  it('shows a ready draft with no checkpoint, whatever was stored last', async () => {
    repository.findDraftOf.mockResolvedValueOnce({
      ...ready,
      reencodeProgress: { stage: 'encoding', percent: 99, at: STARTED.toISOString() },
    });

    const { draft: shown } = await BoardAttachmentService.draft(MEMBER);

    expect(shown).toMatchObject({ state: 'ready', error: null, progress: null });
  });

  it('shows a failed draft with the reason as its author reads it', async () => {
    repository.findDraftOf.mockResolvedValueOnce(failed);

    const { draft: shown } = await BoardAttachmentService.draft(MEMBER);

    expect(shown).toMatchObject({
      state: 'failed',
      error: 'This is longer than we accept. A video can be up to 10 minutes.',
    });
  });

  it('shows no checkpoint when what was stored is not one', async () => {
    repository.findDraftOf.mockResolvedValueOnce({
      ...draft,
      reencodeStatus: 'processing',
      reencodeStartedAt: STARTED,
      reencodeProgress: { stage: 'nonsense' },
    });

    const { draft: shown } = await BoardAttachmentService.draft(MEMBER);

    expect(shown?.progress).toBeNull();
  });
});
