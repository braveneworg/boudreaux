/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { after } from 'next/server';

import { gateAction } from '@/lib/auth/action-gate';
import { signalBoardChange } from '@/lib/board/board-change-signal';
import { BoardAttachmentService } from '@/lib/services/board-attachment-service';
import { BoardRuleError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';
import { allowAttachmentUpload } from '@/lib/utils/submission-allowances';

import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from './board-attachment-actions';

vi.mock('server-only', () => ({}));
// Run at once here; the spec checks the work was handed to `after`, not called directly.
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
vi.mock('@/lib/services/board-attachment-service', () => ({
  BoardAttachmentService: {
    requestUpload: vi.fn(async () => ({
      uploadUrl: 'https://signed.example/put',
      uploadKey: `uploads/${'a'.repeat(24)}/11111111-2222-3333`,
    })),
    // The first confirm of an upload: it made the draft and started its re-encode.
    confirmUpload: vi.fn(async () => ({ attachmentId: 'c'.repeat(24), reencodeStarted: true })),
    runReencode: vi.fn(),
    removeDraft: vi.fn(),
  },
}));

const USER_ID = 'a'.repeat(24);
const ATTACHMENT_ID = 'c'.repeat(24);
const UPLOAD_KEY = `uploads/${USER_ID}/11111111-2222-3333`;
const user = { id: USER_ID, username: 'ann', role: 'user' };
const viewer: BoardViewer = {
  id: USER_ID,
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'held',
};
const REFUSAL = { success: false as const, error: 'Unauthorized', code: 'FORBIDDEN' as const };

const request = { contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false };
const confirm = { uploadKey: UPLOAD_KEY, fileName: 'take.mp3' };
const remove = { attachmentId: ATTACHMENT_ID };
const target = { uploadUrl: 'https://signed.example/put', uploadKey: UPLOAD_KEY };

const service = vi.mocked(BoardAttachmentService);

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({ success: true, session: { user } as never });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
});

describe.each([
  ['requestBoardUploadAction', requestBoardUploadAction, request],
  ['confirmBoardUploadAction', confirmBoardUploadAction, confirm],
  ['removeBoardDraftAction', removeBoardDraftAction, remove],
] as const)('%s', (_name, action, input) => {
  it('crosses the gate as signed-in', async () => {
    await action(input);

    expect(vi.mocked(gateAction).mock.calls).toEqual([['signed-in']]);
  });

  it('answers the gate’s refusal and reaches no service', async () => {
    vi.mocked(gateAction).mockResolvedValueOnce(REFUSAL);

    await expect(action(input)).resolves.toEqual(REFUSAL);
    expect([
      service.requestUpload.mock.calls,
      service.confirmUpload.mock.calls,
      service.removeDraft.mock.calls,
    ]).toEqual([[], [], []]);
  });

  it('refuses input of the wrong shape', async () => {
    await expect(action({} as never)).resolves.toMatchObject({
      success: false,
      code: 'INVALID_INPUT',
    });
  });

  it('tells no open board to read again: a draft is its author’s alone', async () => {
    await action(input);

    expect(signalBoardChange).not.toHaveBeenCalled();
  });
});

describe('requestBoardUploadAction', () => {
  it('answers where to upload the file', async () => {
    await expect(requestBoardUploadAction(request)).resolves.toEqual({
      success: true,
      data: target,
    });
    expect(service.requestUpload.mock.calls).toEqual([[viewer, request]]);
  });

  it('counts the upload against the member’s day, which bounds what re-encoding costs', async () => {
    await requestBoardUploadAction(request);

    expect(vi.mocked(allowAttachmentUpload).mock.calls).toEqual([[USER_ID]]);
  });

  it('refuses a member past the day’s uploads, and signs nothing', async () => {
    vi.mocked(allowAttachmentUpload).mockResolvedValueOnce(false);

    await expect(requestBoardUploadAction(request)).resolves.toEqual({
      success: false,
      error: 'You have added a lot of files today. Try again tomorrow.',
      code: 'LIMIT_EXCEEDED',
    });
    expect(service.requestUpload).not.toHaveBeenCalled();
  });

  it('shows the member the rule the service raised', async () => {
    service.requestUpload.mockRejectedValueOnce(
      new BoardRuleError('INVALID_INPUT', 'Attaching is not set up yet.')
    );

    await expect(requestBoardUploadAction(request)).resolves.toEqual({
      success: false,
      error: 'Attaching is not set up yet.',
      code: 'INVALID_INPUT',
    });
  });

  it('hides a failure that is not a rule', async () => {
    service.requestUpload.mockRejectedValueOnce(new Error('S3 said no: bucket-name'));

    await expect(requestBoardUploadAction(request)).resolves.toEqual({
      success: false,
      error: 'We could not start that upload. Please try again.',
      code: 'UNKNOWN',
    });
  });
});

describe('confirmBoardUploadAction', () => {
  it('answers the draft it made', async () => {
    await expect(confirmBoardUploadAction(confirm)).resolves.toEqual({
      success: true,
      data: { attachmentId: ATTACHMENT_ID },
    });
    expect(service.confirmUpload.mock.calls).toEqual([[viewer, confirm]]);
  });

  it('runs the re-encode this confirm started once the response has been sent', async () => {
    await confirmBoardUploadAction(confirm);

    expect([vi.mocked(after).mock.calls.length, service.runReencode.mock.calls]).toEqual([
      1,
      [[ATTACHMENT_ID]],
    ]);
  });

  it('runs no re-encode for a confirm that started none: the draft was already made', async () => {
    service.confirmUpload.mockResolvedValueOnce({
      attachmentId: ATTACHMENT_ID,
      reencodeStarted: false,
    });

    await confirmBoardUploadAction(confirm);

    expect([vi.mocked(after).mock.calls, service.runReencode.mock.calls]).toEqual([[], []]);
  });

  it('schedules no re-encode for an upload that was refused', async () => {
    service.confirmUpload.mockRejectedValueOnce(
      new BoardRuleError('INVALID_INPUT', 'That upload is not yours.')
    );

    await expect(confirmBoardUploadAction(confirm)).resolves.toMatchObject({
      success: false,
      error: 'That upload is not yours.',
    });
    expect(after).not.toHaveBeenCalled();
  });

  it('refuses a key that is not an upload key', async () => {
    await expect(
      confirmBoardUploadAction({ ...confirm, uploadKey: 'copies/x/y/copy.mp4' })
    ).resolves.toMatchObject({ success: false, code: 'INVALID_INPUT' });
    expect(service.confirmUpload).not.toHaveBeenCalled();
  });

  it('hides a failure that is not a rule', async () => {
    service.confirmUpload.mockRejectedValueOnce(new Error('boom'));

    await expect(confirmBoardUploadAction(confirm)).resolves.toMatchObject({
      success: false,
      error: 'We could not add that file. Please try again.',
    });
  });
});

describe('removeBoardDraftAction', () => {
  it('removes the draft and names it', async () => {
    await expect(removeBoardDraftAction(remove)).resolves.toEqual({
      success: true,
      data: { attachmentId: ATTACHMENT_ID },
    });
    expect(service.removeDraft.mock.calls).toEqual([[viewer, ATTACHMENT_ID]]);
  });

  it('shows the member why it cannot be removed yet', async () => {
    service.removeDraft.mockRejectedValueOnce(
      new BoardRuleError('INVALID_INPUT', 'This attachment is still processing.')
    );

    await expect(removeBoardDraftAction(remove)).resolves.toMatchObject({
      success: false,
      error: 'This attachment is still processing.',
    });
  });

  it('hides a failure that is not a rule', async () => {
    service.removeDraft.mockRejectedValueOnce(new Error('boom'));

    await expect(removeBoardDraftAction(remove)).resolves.toMatchObject({
      success: false,
      error: 'We could not remove that attachment. Please try again.',
    });
  });
});
