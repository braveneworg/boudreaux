/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { gateAction } from '@/lib/auth/action-gate';
import { UPLOAD_AGREEMENT_VERSION } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';
import { BOARD_MEMBER_VIEWER, boardAttachmentRecord } from '@/test-utils/board-record-fixtures';

import { requestBoardUploadAction } from './board-attachment-actions';

/**
 * What a request for an upload address costs. The action and the attachment
 * service are the real ones, because the rule is about what the browser is
 * answered and what the member's day is charged together: a request that is
 * refused costs nothing. The service's storage, its file store and the
 * allowance are faked.
 */

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: vi.fn() }));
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
  BoardAttachmentRepository: { findDraftOf: vi.fn(async () => null) },
}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findUploadAgreementVersion: vi.fn(), acceptUploadAgreement: vi.fn() },
}));
vi.mock('@/lib/services/attachment-reencode', () => ({ attachmentsAvailable: vi.fn(() => true) }));
vi.mock('@/lib/services/job-runner/job-runner', () => ({ jobRunner: {} }));
vi.mock('@/lib/services/submission-attachment-store', () => ({
  attachmentStore: { presignUpload: vi.fn(async () => 'https://signed.example/put') },
}));
vi.mock('@/lib/services/board-reencode-job', () => ({
  boardReencodeJob: { kind: 'board-reencode' },
}));

const USER_ID = 'a'.repeat(24);
const viewer: BoardViewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID, attaches: 'held' };
const request = { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false };

const allowance = vi.mocked(allowAttachmentUpload);
const presignUpload = vi.mocked(attachmentStore.presignUpload);
const agreedVersion = vi.mocked(UserRepository.findUploadAgreementVersion);

/** Stand in for who is asking, as the action reads them. */
const asks = (who: BoardViewer): void => {
  vi.mocked(BoardViewerService.resolve).mockResolvedValueOnce(who);
};

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({
    success: true,
    session: { user: { id: USER_ID, username: 'ann', role: 'user' } } as never,
  });
});

describe('requestBoardUploadAction, with the attachment service', () => {
  it('answers an upload address, and counts it against the member’s day', async () => {
    asks(viewer);
    agreedVersion.mockResolvedValueOnce(UPLOAD_AGREEMENT_VERSION);

    const answer = await requestBoardUploadAction(request);

    expect([answer, allowance.mock.calls]).toEqual([
      {
        success: true,
        data: {
          uploadUrl: 'https://signed.example/put',
          uploadKey: expect.stringContaining(`uploads/${USER_ID}/`),
        },
      },
      [[USER_ID]],
    ]);
  });

  it.each([
    [
      'who may not attach',
      () => asks({ ...viewer, attaches: 'never' }),
      request,
      'A moderator has to let you attach video and audio first.',
    ],
    [
      'whose file is no video or audio',
      () => asks(viewer),
      { ...request, contentType: 'image/jpeg' },
      'That kind of file is not accepted. Attach a video or an audio file.',
    ],
    [
      'who already holds a draft',
      () => {
        asks(viewer);
        vi.mocked(BoardAttachmentRepository.findDraftOf).mockResolvedValueOnce(
          boardAttachmentRecord()
        );
      },
      request,
      'You already have an attachment waiting. Post it or remove it first.',
    ],
    [
      'who has not accepted the upload agreement',
      () => {
        asks(viewer);
        agreedVersion.mockResolvedValueOnce(null);
      },
      request,
      'Accept the upload agreement to attach a file.',
    ],
  ])(
    'charges a member %s nothing for the request it refuses',
    async (_who, arrange, input, error) => {
      arrange();

      const answer = await requestBoardUploadAction(input);

      expect([answer, allowance.mock.calls, presignUpload.mock.calls]).toEqual([
        { success: false, error, code: 'INVALID_INPUT' },
        [],
        [],
      ]);
    }
  );

  it('refuses a member past the day’s uploads as before, and signs nothing', async () => {
    asks(viewer);
    agreedVersion.mockResolvedValueOnce(UPLOAD_AGREEMENT_VERSION);
    allowance.mockResolvedValueOnce(false);

    const answer = await requestBoardUploadAction(request);

    expect([answer, presignUpload.mock.calls]).toEqual([
      {
        success: false,
        error: 'You have added a lot of files today. Try again tomorrow.',
        code: 'LIMIT_EXCEEDED',
      },
      [],
    ]);
  });
});
