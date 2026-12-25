/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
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

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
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
const remove = vi.mocked(removeBoardDraftAction);
const put = vi.mocked(putWithProgress);
const ASKED = {
  success: true as const,
  data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
};
const DRAFT = { success: true as const, data: { attachmentId: DRAFT_ID } };
const NOT_ARRIVED = {
  success: false as const,
  error: 'That upload did not arrive. Try the file again.',
  code: 'INVALID_INPUT' as const,
};

const CANCELLING = 'Cancelling the upload of demo.mp3.';

type Asked = Awaited<ReturnType<typeof requestBoardUploadAction>>;
type Answered = Awaited<ReturnType<typeof confirmBoardUploadAction>>;

/** A confirm the test answers itself, so Cancel can be pressed while it is on its way. */
const heldConfirm = () => {
  const held = Promise.withResolvers<Answered>();
  confirm.mockImplementationOnce(() => held.promise);

  return held;
};

/** Pick a file and wait until its confirm is on its way. */
const pickFileUntilItsConfirm = async (): Promise<void> => {
  await pickFile();
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
};

const pressCancel = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
};

/** The composer has finished with the file, and holds no draft attachment. */
const finishedWithNoDraft = async (): Promise<void> => {
  await waitFor(() => expect(attachButton()).toBeEnabled());
};

/**
 * The composer's interface, for what no control on the bar shows while a
 * file is on its way: the draft attachment it holds, and a read of it.
 */
const Held = () => {
  const attachment = useBoardComposerAttachment();
  const draft = attachment?.state?.draft;

  return (
    <>
      <button type="button" onClick={() => attachment?.readAgain()}>
        Read the draft attachment again
      </button>
      <p>{draft ? `holds a ${draft.state} draft attachment` : 'holds none'}</p>
    </>
  );
};

installBoardComposerServer();

beforeEach(() => {
  request.mockReset().mockResolvedValue(ASKED);
  confirm.mockReset().mockResolvedValue(DRAFT);
  remove.mockReset().mockResolvedValue(DRAFT);
  put.mockReset().mockResolvedValue(undefined);
});

describe('a file cancelled before its confirm was sent', () => {
  it('is not confirmed when it was cancelled while its address was asked for', async () => {
    const asked = Promise.withResolvers<Asked>();
    request.mockImplementationOnce(() => asked.promise);
    renderBoardComposer();
    await pickFile();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel upload' }));
    await act(async () => asked.resolve(ASKED));

    await finishedWithNoDraft();
    expect(confirm.mock.calls).toEqual([]);
  });

  it('is not confirmed when it was cancelled as its upload ended', async () => {
    const sent = Promise.withResolvers<void>();
    put.mockImplementationOnce(() => sent.promise);
    renderBoardComposer();
    await pickFile();
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));

    // Between the upload's end and the confirm: narrower than a timer can aim at, so it is placed.
    act(() => {
      sent.resolve();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
    });

    await finishedWithNoDraft();
    expect(confirm.mock.calls).toEqual([]);
  });
});

describe('a file cancelled while its confirm was on its way', () => {
  it('is removed once the confirm has made it a draft attachment', async () => {
    const confirmed = heldConfirm();
    renderBoardComposer();
    await pickFileUntilItsConfirm();

    await pressCancel();
    await act(async () => confirmed.resolve(DRAFT));

    await finishedWithNoDraft();
    expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]);
  });

  it('has nothing removed when the confirm fails', async () => {
    const confirmed = heldConfirm();
    renderBoardComposer();
    await pickFileUntilItsConfirm();

    await pressCancel();
    await act(async () => confirmed.resolve(NOT_ARRIVED));

    await finishedWithNoDraft();
    expect(remove.mock.calls).toEqual([]);
  });

  it('is removed when the member left the board instead', async () => {
    const confirmed = heldConfirm();
    const { leave } = renderBoardComposer();
    await pickFileUntilItsConfirm();

    leave();
    await act(async () => confirmed.resolve(DRAFT));

    await waitFor(() => expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]));
  });
});

describe('a file that was not cancelled', () => {
  it('stays the draft attachment once it is confirmed', async () => {
    renderBoardComposer();
    await waitFor(() => expect(attachButton()).toBeEnabled());
    serveDraft(draftOf({ state: 'processing' }));

    await pickFile();

    expect(await screen.findByRole('status')).toHaveTextContent('Processing demo.mp3.');
    expect(remove.mock.calls).toEqual([]);
  });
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
    const confirmed = heldConfirm();
    const removed = Promise.withResolvers<Answered>();
    remove.mockImplementationOnce(() => removed.promise);
    renderBoardComposer({ beside: <Held /> });
    await pickFileUntilItsConfirm();
    await pressCancel();

    // From its confirm until its removal the server has the file as a draft attachment, here a ready one.
    serveDraft(draftOf());
    await act(async () => confirmed.resolve(DRAFT));
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    // Anything on the board may read it meanwhile.
    await userEvent.click(screen.getByRole('button', { name: 'Read the draft attachment again' }));
    await screen.findByText('holds a ready draft attachment');

    expect(screen.queryByText('will be posted', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(CANCELLING);
    serveDraft(NO_DRAFT);
    await act(async () => removed.resolve(DRAFT));
    await finishedWithNoDraft();
  });
});
