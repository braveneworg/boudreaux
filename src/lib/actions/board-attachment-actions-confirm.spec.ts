/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { boardReencodeJob } from '@/lib/services/board-reencode-job';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { jobRunner } from '@/lib/services/job-runner/job-runner';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { BOARD_MEMBER_VIEWER, boardAttachmentRecord } from '@/test-utils/board-record-fixtures';

import { confirmBoardUploadAction } from './board-attachment-actions';

/**
 * Which confirms run a re-encode. The action and the attachment service are
 * the real ones, because the rule lies between them: the service knows
 * whether this confirm started the re-encode, and the action schedules the
 * run. The service's storage, its file store and the job runner are faked.
 */

vi.mock('server-only', () => ({}));
// Run at once: what is handed to `after` is what runs once the response is sent.
vi.mock('next/server', () => ({ after: vi.fn((task: () => unknown) => task()) }));
vi.mock('@/lib/auth/action-gate');
vi.mock('@/lib/board/board-change-signal', () => ({ signalBoardChange: vi.fn() }));
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardActionLimiter: { check: vi.fn() },
  BOARD_ACTION_LIMIT: 60,
}));
vi.mock('@/lib/utils/logger', () => ({
  loggers: { board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } },
}));
vi.mock('@/lib/utils/submission-allowances', () => ({
  allowAttachmentUpload: vi.fn(async () => true),
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/repositories/board-attachment-repository', () => ({
  BoardAttachmentRepository: { createDraft: vi.fn(), findDraftOf: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(), acceptUploadAgreement: vi.fn() },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({
  jobRunner: { trigger: vi.fn(), run: vi.fn(async () => ({ status: 'dispatched' })) },
}));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: {
    presignUpload: vi.fn(),
    headUpload: vi.fn(),
    deletePrivate: vi.fn(async () => undefined),
  },
}));
vi.mock('@/lib/services/board-reencode-job', () => ({
  boardReencodeJob: { kind: 'board-reencode' },
}));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const UPLOAD_KEY = `uploads/${USER_ID}/11111111-2222-3333`;
const viewer: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const confirm = { uploadKey: UPLOAD_KEY, fileName: 'take.mp3' };
const ANSWER = { success: true, data: { attachmentId: ATTACHMENT_ID } };

const repository = vi.mocked(BoardAttachmentRepository);
const runner = vi.mocked(jobRunner);

/** Stand in for the file the store holds under the confirmed key. */
const uploaded = (): void => {
  vi.mocked(attachmentStore.headUpload).mockResolvedValueOnce({
    contentType: 'audio/mpeg',
    bytes: 2048,
  });
};

/** The first confirm of an upload: it becomes a new draft. */
const confirmsNewDraft = (): void => {
  uploaded();
  repository.createDraft.mockResolvedValueOnce({
    status: 'created',
    attachment: boardAttachmentRecord({ id: ATTACHMENT_ID, uploadKey: UPLOAD_KEY }),
  });
};

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({
    success: true,
    session: { user: { id: USER_ID, username: 'ann', role: 'user' } } as never,
  });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe('confirmBoardUploadAction, with the attachment service', () => {
  it('runs the re-encode of the draft this confirm made', async () => {
    confirmsNewDraft();
    runner.trigger.mockResolvedValueOnce({
      success: true,
      data: { status: 'pending', started: true },
    });

    const answer = await confirmBoardUploadAction(confirm);

    expect([answer, runner.run.mock.calls]).toEqual([
      ANSWER,
      [[boardReencodeJob, ATTACHMENT_ID, undefined]],
    ]);
  });

  // The upload is still in the store and the member's draft was made from it:
  // this is the confirm sent a second time. It does not look at what became
  // of the draft's re-encode, finished or failed: it starts and runs nothing.
  it('runs no second re-encode for the draft an earlier confirm made', async () => {
    uploaded();
    repository.createDraft.mockResolvedValueOnce({ status: 'taken' });
    repository.findDraftOf.mockResolvedValueOnce(
      boardAttachmentRecord({ id: ATTACHMENT_ID, uploadKey: UPLOAD_KEY })
    );

    const answer = await confirmBoardUploadAction(confirm);

    expect([answer, runner.trigger.mock.calls, runner.run.mock.calls]).toEqual([ANSWER, [], []]);
  });

  it.each([
    [
      'that was gone before it could be started',
      { success: false, error: 'Attachment not found.', code: 'NOT_FOUND' },
    ],
    [
      'whose re-encode the runner says is already in flight',
      { success: true, data: { status: 'processing', started: false } },
    ],
  ] as const)('runs no re-encode for a new draft %s', async (_which, triggered) => {
    confirmsNewDraft();
    runner.trigger.mockResolvedValueOnce(triggered);

    const answer = await confirmBoardUploadAction(confirm);

    expect([answer, runner.run.mock.calls]).toEqual([ANSWER, []]);
  });
});
