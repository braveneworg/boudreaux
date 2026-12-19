/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, renderHook } from '@testing-library/react';

import {
  confirmBoardUploadAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';

import { useBoardAttachmentUpload } from './use-board-attachment-upload';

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

const TARGET = { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' };
const REQUESTED = { success: true as const, data: TARGET };
const CONFIRMED = { success: true as const, data: { attachmentId: 'a1' } };
const refused = (error: string) => ({
  success: false as const,
  error,
  code: 'INVALID_INPUT' as const,
});

const fileOf = (name: string, type: string, bytes = 1024): File => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
};
const song = fileOf('demo.mp3', 'audio/mpeg');

const request = vi.mocked(requestBoardUploadAction);
const confirm = vi.mocked(confirmBoardUploadAction);
const put = vi.mocked(putWithProgress);

/** A `PUT` the test settles itself, so it can look at the upload on its way. */
const heldPut = () => {
  const held = Promise.withResolvers<void>();
  put.mockImplementationOnce(() => held.promise);
  return held;
};

const started = async (file: File = song, acceptAgreement = false) => {
  const hook = renderHook(() => useBoardAttachmentUpload());
  await act(() => hook.result.current.start(file, acceptAgreement));
  return hook;
};

beforeEach(() => {
  request.mockReset().mockResolvedValue(REQUESTED);
  confirm.mockReset().mockResolvedValue(CONFIRMED);
  put.mockReset().mockResolvedValue(undefined);
  invalidateQueries.mockClear();
});

describe('useBoardAttachmentUpload', () => {
  it('asks where to put the file, as its accepted type and size', async () => {
    await started(fileOf('demo.mp3', 'audio/mpeg', 2048), true);

    expect(request.mock.calls).toEqual([
      [{ contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: true }],
    ]);
  });

  it('takes the type from the file’s name when the browser reports none', async () => {
    await started(fileOf('clip.mp4', ''));

    expect(request.mock.calls[0]?.[0]).toMatchObject({ contentType: 'video/mp4' });
  });

  it('puts the file where it was told, as that type', async () => {
    await started();

    expect(put.mock.calls.map(([url, body, { contentType }]) => [url, body, contentType])).toEqual([
      [TARGET.uploadUrl, song, 'audio/mpeg'],
    ]);
  });

  it('confirms the upload under the file’s own name, once it has arrived', async () => {
    await started();

    expect(confirm.mock.calls).toEqual([[{ uploadKey: TARGET.uploadKey, fileName: 'demo.mp3' }]]);
    expect(put.mock.invocationCallOrder[0]).toBeLessThan(confirm.mock.invocationCallOrder[0] ?? 0);
  });

  it('reads the draft again once the file is one, and holds nothing itself', async () => {
    const { result } = await started();

    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['board', 'draftAttachment'] }]]);
    expect([result.current.upload, result.current.error]).toEqual([null, null]);
  });

  it('shows the file on its way, with how much has been sent', async () => {
    const held = heldPut();
    const { result } = renderHook(() => useBoardAttachmentUpload());

    act(() => void result.current.start(song, false));
    await vi.waitFor(() => expect(put).toHaveBeenCalled());
    act(() => put.mock.calls[0]?.[2].onProgress?.(0.42));

    expect(result.current.upload).toEqual({ fileName: 'demo.mp3', fraction: 0.42 });
    await act(async () => held.resolve());
  });

  it.each([
    [
      'a picture',
      fileOf('cover.jpg', 'image/jpeg'),
      'That kind of file is not accepted. Attach a video or an audio file.',
    ],
    [
      'a file nothing recognises',
      fileOf('notes.txt', 'text/plain'),
      'That kind of file is not accepted. Attach a video or an audio file.',
    ],
    [
      'audio past its limit',
      fileOf('long.mp3', 'audio/mpeg', 50 * 1024 * 1024 + 1),
      'An audio file can be up to 50 MB.',
    ],
  ])('refuses %s before anything is asked for', async (_what, file, message) => {
    const { result } = await started(file);

    expect([result.current.error, request.mock.calls]).toEqual([message, []]);
  });

  it('says why the server would not take the file, and uploads nothing', async () => {
    request.mockResolvedValueOnce(refused('You already have an attachment waiting.'));

    const { result } = await started();

    expect([result.current.error, put.mock.calls]).toEqual([
      'You already have an attachment waiting.',
      [],
    ]);
  });

  it('says why the upload did not finish, and confirms nothing', async () => {
    put.mockRejectedValueOnce(new Error('The upload was refused (403).'));

    const { result } = await started();

    expect([result.current.error, result.current.upload, confirm.mock.calls]).toEqual([
      'The upload was refused (403).',
      null,
      [],
    ]);
  });

  it('says why the file could not become a draft', async () => {
    confirm.mockResolvedValueOnce(refused('That upload did not arrive. Try the file again.'));

    const { result } = await started();

    expect(result.current.error).toBe('That upload did not arrive. Try the file again.');
  });

  it('cancels the file on its way when dismissed, and calls that no failure', async () => {
    put.mockImplementationOnce(
      (_url, _body, { signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('The upload was cancelled.'), { name: 'AbortError' }))
          );
        })
    );
    const { result } = renderHook(() => useBoardAttachmentUpload());
    act(() => void result.current.start(song, false));
    await vi.waitFor(() => expect(put).toHaveBeenCalled());

    await act(async () => result.current.dismiss());

    expect([result.current.upload, result.current.error, confirm.mock.calls]).toEqual([
      null,
      null,
      [],
    ]);
  });

  it('clears what it said about the last file when dismissed', async () => {
    const { result } = await started(fileOf('cover.jpg', 'image/jpeg'));

    act(() => result.current.dismiss());

    expect(result.current.error).toBeNull();
  });

  it('takes another file after the draft could not be read again', async () => {
    invalidateQueries.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useBoardAttachmentUpload());
    await act(() => result.current.start(song, false).catch(() => undefined));

    await act(() => result.current.start(song, false));

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('shows no file on its way after the draft could not be read again', async () => {
    invalidateQueries.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useBoardAttachmentUpload());

    await act(() => result.current.start(song, false).catch(() => undefined));

    expect(result.current.upload).toBeNull();
  });

  it('takes one file at a time', async () => {
    const held = heldPut();
    const { result } = renderHook(() => useBoardAttachmentUpload());
    act(() => void result.current.start(song, false));
    await vi.waitFor(() => expect(put).toHaveBeenCalled());

    await act(() => result.current.start(fileOf('other.mp3', 'audio/mpeg'), false));

    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => held.resolve());
  });
});
