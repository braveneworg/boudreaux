/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { after } from 'next/server';

import { gateAction } from '@/lib/auth/action-gate';
import { BoardPictureService } from '@/lib/services/board-picture-service';
import { BoardRuleError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import { confirmBoardPictureAction, requestBoardPictureAction } from './board-picture-actions';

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
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-picture-service', () => ({
  BoardPictureService: { requestUpload: vi.fn(), confirmUpload: vi.fn(), runReencode: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const PICTURE_ID = 'c'.repeat(24);
const KEY = `uploads/${USER_ID}/11111111-2222-3333`;
const REFUSAL = { success: false as const, error: 'Unauthorized', code: 'FORBIDDEN' as const };
const request = { contentType: 'image/jpeg', fileSize: 2048, acceptAgreement: false };
const target = { uploadUrl: 'https://signed.example/put', uploadKey: KEY };
const viewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID };

const service = vi.mocked(BoardPictureService);

beforeEach(() => {
  vi.mocked(gateAction).mockResolvedValue({
    success: true,
    session: { user: { id: USER_ID } } as never,
  });
  vi.mocked(BoardViewerService.resolve).mockResolvedValue(viewer);
  service.requestUpload.mockReset().mockResolvedValue(target);
  service.confirmUpload
    .mockReset()
    .mockResolvedValue({ pictureId: PICTURE_ID, reencodeStarted: true });
});

describe.each([
  ['requestBoardPictureAction', requestBoardPictureAction, request],
  ['confirmBoardPictureAction', confirmBoardPictureAction, { uploadKey: KEY }],
] as const)('%s', (_name, action, input) => {
  it('crosses the gate as signed-in', async () => {
    await action(input);

    expect(vi.mocked(gateAction).mock.calls).toEqual([['signed-in']]);
  });

  it('answers the gate’s refusal and reaches no service', async () => {
    vi.mocked(gateAction).mockResolvedValueOnce(REFUSAL);

    await expect(action(input)).resolves.toEqual(REFUSAL);
    expect([service.requestUpload.mock.calls, service.confirmUpload.mock.calls]).toEqual([[], []]);
  });

  it('refuses input of the wrong shape', async () => {
    await expect(action({})).resolves.toMatchObject({ success: false, code: 'INVALID_INPUT' });
  });
});

describe('requestBoardPictureAction', () => {
  it('answers where to upload the picture', async () => {
    await expect(requestBoardPictureAction(request)).resolves.toEqual({
      success: true,
      data: target,
    });
    expect(service.requestUpload.mock.calls).toEqual([[viewer, request]]);
  });

  it('shows the member the rule the service raised', async () => {
    service.requestUpload.mockRejectedValueOnce(new BoardRuleError('INVALID_INPUT', 'No.'));

    await expect(requestBoardPictureAction(request)).resolves.toMatchObject({ error: 'No.' });
  });

  it('hides a failure that is not a rule', async () => {
    service.requestUpload.mockRejectedValueOnce(new Error('S3 said no: bucket-name'));

    await expect(requestBoardPictureAction(request)).resolves.toMatchObject({
      error: 'We could not start that upload. Please try again.',
    });
  });
});

describe('confirmBoardPictureAction', () => {
  it('answers the picture and re-encodes it after the response', async () => {
    await expect(confirmBoardPictureAction({ uploadKey: KEY })).resolves.toEqual({
      success: true,
      data: { pictureId: PICTURE_ID },
    });
    expect(after).toHaveBeenCalledTimes(1);
    expect(service.runReencode.mock.calls).toEqual([[PICTURE_ID]]);
  });

  it('runs no second re-encode for a confirm sent twice', async () => {
    service.confirmUpload.mockResolvedValueOnce({ pictureId: PICTURE_ID, reencodeStarted: false });

    await confirmBoardPictureAction({ uploadKey: KEY });

    expect(after).not.toHaveBeenCalled();
  });
});
