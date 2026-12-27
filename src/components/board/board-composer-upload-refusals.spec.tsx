/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  confirmBoardUploadAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  SONG,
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
const NOT_ACCEPTED = 'That kind of file is not accepted. Attach a video or an audio file.';
const refused = (error: string) => ({
  success: false as const,
  error,
  code: 'INVALID_INPUT' as const,
});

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

describe('a file the composer does not attach', () => {
  it.each([
    ['a picture', fileOf('cover.jpg', 'image/jpeg'), NOT_ACCEPTED],
    ['a file nothing recognises', fileOf('notes.txt', 'text/plain'), NOT_ACCEPTED],
    [
      'audio past its limit',
      fileOf('long.mp3', 'audio/mpeg', 50 * 1024 * 1024 + 1),
      'An audio file can be up to 50 MB.',
    ],
  ])('refuses %s before anything is asked for', async (_what, file, message) => {
    renderBoardComposer();

    await pickFile(file);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(request).not.toHaveBeenCalled();
  });

  it('says why the server would not take the file, and uploads nothing', async () => {
    request.mockResolvedValueOnce(refused('You already have an attachment waiting.'));
    renderBoardComposer();

    await attach();

    expect(screen.getByRole('alert')).toHaveTextContent('You already have an attachment waiting.');
    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    ['in the words the upload failed with', new Error('The upload was refused (403).')],
    ['in its own words when the upload gave none', 'dropped'],
  ])('says why the upload did not finish, %s, and confirms nothing', async (_what, failure) => {
    put.mockRejectedValueOnce(failure);
    renderBoardComposer();

    await attach();

    expect(screen.getByRole('alert')).toHaveTextContent(
      failure instanceof Error ? failure.message : 'The upload did not finish. Try the file again.'
    );
    expect(confirm).not.toHaveBeenCalled();
  });

  it('says why the file could not become a draft attachment', async () => {
    confirm.mockResolvedValueOnce(refused('That upload did not arrive. Try the file again.'));
    renderBoardComposer();

    await attach();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'That upload did not arrive. Try the file again.'
    );
  });

  it('clears what it said about the last file when cancelled', async () => {
    renderBoardComposer({ beside: <Probe /> });
    await pickFile(fileOf('cover.jpg', 'image/jpeg'));
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('button', { name: 'Cancel with nothing on its way' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clears what it said about the last file when another is picked', async () => {
    renderBoardComposer();
    await pickFile(fileOf('cover.jpg', 'image/jpeg'));
    await screen.findByRole('alert');

    await attach();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('attaching a file before accepting the upload agreement', () => {
  const question = (): Promise<HTMLElement> => screen.findByRole('alertdialog');
  const open = async (): Promise<void> => {
    serveDraft({ agreed: false, draft: null });
    renderBoardComposer();
    await pickFile();
  };

  it('asks the member to accept it once they pick a file, and uploads nothing yet', async () => {
    await open();

    expect(await question()).toHaveTextContent('Everything I post is my own');
    expect(request).not.toHaveBeenCalled();
  });

  it('uploads the file with their acceptance once they agree', async () => {
    await open();

    await userEvent.click(
      within(await question()).getByRole('button', { name: 'Agree and attach' })
    );

    await waitFor(() =>
      expect(request.mock.calls).toEqual([
        [{ contentType: 'audio/mpeg', fileSize: 1, acceptAgreement: true }],
      ])
    );
  });

  it('uploads nothing when they do not agree', async () => {
    await open();

    await userEvent.click(within(await question()).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(request).not.toHaveBeenCalled();
  });
});
