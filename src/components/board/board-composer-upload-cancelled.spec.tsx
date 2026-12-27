/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  NO_DRAFT,
  attachButton,
  draftOf,
  installBoardComposerServer,
  pickFile,
  pickFileThatStaysOnItsWay,
  renderBoardComposer,
  serveDraft,
} from '@/test-utils/board-composer-scene';

import { useBoardComposerAttachment } from './board-composer';

/**
 * What the composer says of a file from the press on Cancel upload until it
 * has finished with the file. What it asks of the server meanwhile is in
 * `board-composer-upload-cancel.spec.tsx`.
 */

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

const confirm = vi.mocked(confirmBoardUploadAction);
const remove = vi.mocked(removeBoardDraftAction);
const CONFIRMED = { success: true as const, data: { attachmentId: DRAFT_ID } };
const REMOVED = { success: true as const, data: { attachmentId: DRAFT_ID } };
const CANCELLING = 'Cancelling the upload of demo.mp3.';

type Confirmed = Awaited<ReturnType<typeof confirmBoardUploadAction>>;
type Removed = Awaited<ReturnType<typeof removeBoardDraftAction>>;

const pressCancel = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
};

/**
 * The composer's interface, for what no control on the bar shows while a
 * file is on its way: the draft attachment the composer has read, and a
 * read of it.
 */
const WhatTheComposerRead = () => {
  const attachment = useBoardComposerAttachment();
  const draft = attachment?.state?.draft;

  return (
    <>
      <button type="button" onClick={() => attachment?.readAgain()}>
        Read the draft attachment again
      </button>
      <p>{draft ? `read a ${draft.state} draft attachment` : 'read none'}</p>
    </>
  );
};

installBoardComposerServer();

beforeEach(() => {
  vi.mocked(requestBoardUploadAction)
    .mockReset()
    .mockResolvedValue({
      success: true,
      data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
    });
  confirm.mockReset().mockResolvedValue(CONFIRMED);
  remove.mockReset().mockResolvedValue(REMOVED);
  vi.mocked(putWithProgress).mockReset().mockResolvedValue(undefined);
});

describe('what the composer says of a cancelled file', () => {
  it('says it is being cancelled, in place of how much has been sent', async () => {
    renderBoardComposer();
    await pickFileThatStaysOnItsWay();

    await pressCancel();

    expect(screen.getByRole('status')).toHaveTextContent(CANCELLING);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel upload' })).not.toBeInTheDocument();
  });

  it('never says it will be posted while its removal is on its way', async () => {
    const confirmed = Promise.withResolvers<Confirmed>();
    const removed = Promise.withResolvers<Removed>();
    confirm.mockImplementationOnce(() => confirmed.promise);
    remove.mockImplementationOnce(() => removed.promise);
    renderBoardComposer({ beside: <WhatTheComposerRead /> });
    await pickFile();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await pressCancel();

    // From its confirm until its removal the server has the file as a draft attachment, here a ready one.
    serveDraft(draftOf());
    await act(async () => confirmed.resolve(CONFIRMED));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    // Anything on the board may read it meanwhile.
    await userEvent.click(screen.getByRole('button', { name: 'Read the draft attachment again' }));
    await screen.findByText('read a ready draft attachment');

    expect(screen.queryByText('will be posted', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(CANCELLING);
    serveDraft(NO_DRAFT);
    await act(async () => removed.resolve(REMOVED));
    await waitFor(() => expect(attachButton()).toBeEnabled());
  });
});
