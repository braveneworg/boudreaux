/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook } from '@testing-library/react';

import {
  confirmBoardUploadAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';

import { useBoardAttachmentUpload } from './use-board-attachment-upload';

/**
 * What the composer's upload does is asserted at the composer's interface,
 * in `board-composer-upload*.spec.tsx`. These two cases are here because
 * no spec can reach them from there: the query client the composer runs on
 * never rejects a read it was asked to make again, so only a client that
 * does can show that the file on its way is let go of all the same.
 */

const invalidateQueries = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));
vi.mock('@/lib/utils/put-with-progress', async (importActual) => ({
  ...(await importActual<typeof PutWithProgress>()),
  putWithProgress: vi.fn(),
}));

const request = vi.mocked(requestBoardUploadAction);
const song = new File(['x'], 'demo.mp3', { type: 'audio/mpeg' });

/** Attach one file whose re-read of the draft attachment rejects. */
const attachWithAFailingReRead = async () => {
  invalidateQueries.mockRejectedValueOnce(new Error('offline'));
  const hook = renderHook(() => useBoardAttachmentUpload(true));
  await act(() => hook.result.current.attach(song, false).catch(() => undefined));

  return hook;
};

beforeEach(() => {
  invalidateQueries.mockClear();
  request.mockReset().mockResolvedValue({
    success: true,
    data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
  });
  vi.mocked(confirmBoardUploadAction)
    .mockReset()
    .mockResolvedValue({ success: true, data: { attachmentId: 'a1' } });
});

describe('useBoardAttachmentUpload, when reading the draft attachment again rejects', () => {
  it('takes another file', async () => {
    const { result } = await attachWithAFailingReRead();

    await act(() => result.current.attach(song, false));

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('shows no file on its way', async () => {
    const { result } = await attachWithAFailingReRead();

    expect(result.current.onItsWay).toBeNull();
  });
});
