/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  confirmBoardUploadAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  READ_FAILS,
  SONG,
  attachButton,
  draftOf,
  draftReads,
  fileOf,
  installBoardComposerServer,
  pickFile,
  renderBoardComposer,
  serveDraft,
} from '@/test-utils/board-composer-scene';

import { useBoardComposerAttachment } from './board-composer';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));
// The one request that is not `fetch`: the file itself, sent with its progress.
vi.mock('@/lib/utils/put-with-progress', async (importActual) => ({
  ...(await importActual<typeof PutWithProgress>()),
  putWithProgress: vi.fn(),
}));

const request = vi.mocked(requestBoardUploadAction);
const confirm = vi.mocked(confirmBoardUploadAction);
const put = vi.mocked(putWithProgress);
const TARGET = { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' };

/** A `PUT` the test settles itself, so it can look at the file on its way. */
const heldPut = () => {
  const held = Promise.withResolvers<void>();
  put.mockImplementationOnce(() => held.promise);

  return held;
};

/** Pick a file and wait until the composer has finished with it. */
const attach = async (file: File = SONG): Promise<void> => {
  const reads = draftReads();
  await pickFile(file);
  await waitFor(() => expect(draftReads()).toBe(reads + 1));
  await waitFor(() => expect(screen.queryByText(`Uploading ${file.name}`)).not.toBeInTheDocument());
};

/** The composer's interface, used the two ways no control on the bar does. */
const Probe = () => {
  const attachment = useBoardComposerAttachment();

  return (
    <>
      <button
        type="button"
        onClick={() => {
          attachment?.attach(SONG, false);
          attachment?.attach(fileOf('other.mp3', 'audio/mpeg'), false);
        }}
      >
        Attach two files
      </button>
      <button type="button" onClick={() => attachment?.cancel()}>
        Cancel with nothing on its way
      </button>
    </>
  );
};

installBoardComposerServer();

beforeEach(() => {
  request.mockReset().mockResolvedValue({ success: true, data: TARGET });
  confirm.mockReset().mockResolvedValue({ success: true, data: { attachmentId: DRAFT_ID } });
  put.mockReset().mockResolvedValue(undefined);
});

describe('attaching a file in the composer', () => {
  it('asks where to put the file, as its accepted type and size', async () => {
    renderBoardComposer();

    await attach(fileOf('demo.mp3', 'audio/mpeg', 2048));

    expect(request.mock.calls).toEqual([
      [{ contentType: 'audio/mpeg', fileSize: 2048, acceptAgreement: false }],
    ]);
  });

  it('takes the type from the file’s name when the browser reports none', async () => {
    renderBoardComposer();

    await attach(fileOf('clip.mp4', ''));

    expect(request.mock.calls[0]?.[0]).toMatchObject({ contentType: 'video/mp4' });
  });

  it('puts the file where it was told, as that type', async () => {
    renderBoardComposer();

    await attach();

    expect(put.mock.calls.map(([url, body, { contentType }]) => [url, body, contentType])).toEqual([
      [TARGET.uploadUrl, SONG, 'audio/mpeg'],
    ]);
  });

  it('confirms the upload under the file’s own name, once it has arrived', async () => {
    renderBoardComposer();

    await attach();

    expect(confirm.mock.calls).toEqual([[{ uploadKey: TARGET.uploadKey, fileName: 'demo.mp3' }]]);
    expect(put.mock.invocationCallOrder[0]).toBeLessThan(confirm.mock.invocationCallOrder[0] ?? 0);
  });

  it('reads the draft attachment again once the file is one, and holds nothing itself', async () => {
    renderBoardComposer();
    await waitFor(() => expect(attachButton()).toBeEnabled());
    serveDraft(draftOf({ state: 'processing' }));

    await attach();

    expect(await screen.findByRole('status')).toHaveTextContent('Processing demo.mp3.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the file on its way, with how much has been sent', async () => {
    const held = heldPut();
    renderBoardComposer();
    await pickFile();
    await screen.findByText('Uploading demo.mp3');

    act(() => put.mock.calls[0]?.[2].onProgress?.(0.42));

    expect(screen.getByRole('progressbar', { name: 'Uploaded' })).toHaveAttribute('value', '0.42');
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(attachButton()).not.toBeInTheDocument();
    await act(async () => held.resolve());
  });

  it('cancels the file on its way when asked, and calls that no failure', async () => {
    put.mockImplementationOnce(
      (_url, _body, { signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('The upload was cancelled.'), { name: 'AbortError' }))
          );
        })
    );
    renderBoardComposer();
    await pickFile();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel upload' }));

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('takes another file after the draft attachment could not be read again', async () => {
    renderBoardComposer();
    await waitFor(() => expect(attachButton()).toBeEnabled());
    serveDraft(READ_FAILS);
    await attach();

    expect(screen.queryByText('Uploading demo.mp3')).not.toBeInTheDocument();
    await attach();

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('takes one file at a time', async () => {
    const held = heldPut();
    renderBoardComposer({ beside: <Probe /> });
    await waitFor(() => expect(attachButton()).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: 'Attach two files' }));
    await screen.findByText('Uploading demo.mp3');

    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => held.resolve());
  });
});
