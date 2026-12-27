/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook, waitFor } from '@testing-library/react';

import {
  confirmBoardPictureAction,
  requestBoardPictureAction,
} from '@/lib/actions/board-picture-actions';
import { BOARD_PICTURE_TYPE_MESSAGE } from '@/lib/constants/board-pictures';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import {
  createBoardComposerWrapper,
  fileOf,
  installBoardComposerServer,
  serveBoardRead,
} from '@/test-utils/board-composer-scene';

import { useBoardPictureUpload } from './use-board-picture-upload';

// What the dialog makes of these is in `board-picture-dialog.spec.tsx`.

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({}));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/board-picture-actions', () => ({
  requestBoardPictureAction: vi.fn(),
  confirmBoardPictureAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
vi.mock('@/lib/utils/put-with-progress', async (importActual) => ({
  ...(await importActual<typeof PutWithProgress>()),
  putWithProgress: vi.fn(),
}));

const request = vi.mocked(requestBoardPictureAction);
const confirm = vi.mocked(confirmBoardPictureAction);
const put = vi.mocked(putWithProgress);

const PICTURE_ID = 'e'.repeat(24);
const PICTURE_READ = `/api/board/pictures/${PICTURE_ID}`;
const DISC = fileOf('disc.jpg', 'image/jpeg');
const SLEEVE = fileOf('sleeve.png', 'image/png');

const renderUpload = () =>
  renderHook(() => useBoardPictureUpload(), { wrapper: createBoardComposerWrapper() });

installBoardComposerServer();

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => `blob:${(file as File).name}`);
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  request.mockReset().mockResolvedValue({
    success: true,
    data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/e' },
  });
  confirm.mockReset().mockResolvedValue({ success: true, data: { pictureId: PICTURE_ID } });
  put.mockReset().mockResolvedValue(undefined);
  serveBoardRead(PICTURE_READ, { id: PICTURE_ID, state: 'ready', error: null });
});

describe('useBoardPictureUpload', () => {
  it('is ready once the server says the picture is', async () => {
    const { result } = renderUpload();

    await act(() => result.current.upload(DISC, false));

    await waitFor(() => expect(result.current.picture?.stage).toBe('ready'));
    expect(result.current.picture?.pictureId).toBe(PICTURE_ID);
  });

  it('says how much has been sent', async () => {
    put.mockImplementation(async (_url, _file, { onProgress }) => {
      onProgress?.(0.4);
      await new Promise(() => undefined);
    });
    const { result } = renderUpload();

    act(() => void result.current.upload(DISC, false));

    await waitFor(() => expect(result.current.picture?.fraction).toBe(0.4));
  });

  it('lets another file take the place of one on its way', async () => {
    put.mockReturnValueOnce(new Promise(() => undefined));
    const { result } = renderUpload();
    act(() => void result.current.upload(DISC, false));
    await waitFor(() => expect(put).toHaveBeenCalled());

    await act(() => result.current.upload(SLEEVE, false));

    expect(put.mock.calls[0]?.[2].signal?.aborted).toBe(true);
    expect(result.current.picture?.file).toBe(SLEEVE);
  });

  it('does not confirm a file that was let go of as the last of it arrived', async () => {
    const { result } = renderUpload();
    put.mockImplementation(async () => act(() => result.current.clear()));

    await act(() => result.current.upload(DISC, false));

    expect(confirm).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ picture: null, error: null });
  });

  it('says nothing of an upload that was stopped', async () => {
    const { result } = renderUpload();
    put.mockImplementation(async () => {
      act(() => result.current.clear());
      throw new DOMException('Stopped', 'AbortError');
    });

    await act(() => result.current.upload(DISC, false));

    expect(result.current).toMatchObject({ picture: null, error: null });
  });

  it('says an upload did not finish', async () => {
    put.mockRejectedValue(new Error('dropped'));
    const { result } = renderUpload();

    await act(() => result.current.upload(DISC, false));

    expect(result.current.error).toBe('The upload did not finish. Try the picture again.');
  });

  it('says why the server would not keep the file', async () => {
    confirm.mockResolvedValue({
      success: false,
      error: 'That is no picture.',
      code: 'INVALID_INPUT',
    });
    const { result } = renderUpload();

    await act(() => result.current.upload(DISC, false));

    expect(result.current).toMatchObject({ picture: null, error: 'That is no picture.' });
  });

  it('says a picture could not be processed when the server gives no reason', async () => {
    serveBoardRead(PICTURE_READ, { id: PICTURE_ID, state: 'failed', error: null });
    const { result } = renderUpload();

    await act(() => result.current.upload(DISC, false));

    await waitFor(() =>
      expect(result.current.error).toBe('That picture could not be processed. Try another one.')
    );
  });

  it('refuses a file of a type it has never heard of', async () => {
    const { result } = renderUpload();

    await act(() => result.current.upload(fileOf('disc.xyz', ''), false));

    expect(result.current).toMatchObject({ picture: null, error: BOARD_PICTURE_TYPE_MESSAGE });
    expect(request).not.toHaveBeenCalled();
  });
});
