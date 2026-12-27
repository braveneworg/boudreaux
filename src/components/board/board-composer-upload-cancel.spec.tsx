/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  NO_DRAFT,
  attachButton,
  draftOf,
  draftReads,
  installBoardComposerServer,
  pickFile,
  renderBoardComposer,
  serveDraft,
} from '@/test-utils/board-composer-scene';

/**
 * What the composer asks of the server for a file that was cancelled, at
 * each point it can be. What it says meanwhile is in
 * `board-composer-upload-cancelled.spec.tsx`.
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

const request = vi.mocked(requestBoardUploadAction);
const confirm = vi.mocked(confirmBoardUploadAction);
const remove = vi.mocked(removeBoardDraftAction);
const put = vi.mocked(putWithProgress);
const ASKED = {
  success: true as const,
  data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
};
const CONFIRMED = { success: true as const, data: { attachmentId: DRAFT_ID } };
const REMOVED = { success: true as const, data: { attachmentId: DRAFT_ID } };
const NOT_ARRIVED = {
  success: false as const,
  error: 'That upload did not arrive. Try the file again.',
  code: 'INVALID_INPUT' as const,
};
const NOT_REMOVED = {
  success: false as const,
  error: 'We could not remove that attachment. Please try again.',
  code: 'UNKNOWN' as const,
};

type Asked = Awaited<ReturnType<typeof requestBoardUploadAction>>;
type Confirmed = Awaited<ReturnType<typeof confirmBoardUploadAction>>;

/** A confirm the test answers itself, so the file can be cancelled while it is on its way. */
const confirmTheTestAnswers = () => {
  const answer = Promise.withResolvers<Confirmed>();
  confirm.mockImplementationOnce(() => answer.promise);

  return answer;
};

/** Pick a file and wait until its confirm is on its way. */
const pickFileUntilItsConfirm = async (): Promise<void> => {
  await pickFile();
  await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
};

const pressCancel = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
};

/** The composer has finished with the file, and nothing is attached. */
const finishedWithNothingAttached = async (): Promise<void> => {
  await waitFor(() => expect(attachButton()).toBeEnabled());
};

installBoardComposerServer();

beforeEach(() => {
  request.mockReset().mockResolvedValue(ASKED);
  confirm.mockReset().mockResolvedValue(CONFIRMED);
  remove.mockReset().mockResolvedValue(REMOVED);
  put.mockReset().mockResolvedValue(undefined);
  vi.mocked(toast.error).mockReset();
});

describe('a file cancelled before its confirm was sent', () => {
  // Never red: the `PUT` refuses a signal that has already fired, as its own
  // spec proves and this stand-in does. It pins what follows at the composer.
  it('is not confirmed when it was cancelled while its address was asked for', async () => {
    const asked = Promise.withResolvers<Asked>();
    request.mockImplementationOnce(() => asked.promise);
    put.mockImplementationOnce((_url, _body, { signal }) =>
      signal?.aborted
        ? Promise.reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }))
        : Promise.resolve()
    );
    renderBoardComposer();
    await pickFile();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel upload' }));
    await act(async () => asked.resolve(ASKED));

    await finishedWithNothingAttached();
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

    await finishedWithNothingAttached();
    expect(confirm.mock.calls).toEqual([]);
  });
});

describe('a file cancelled while its confirm was on its way', () => {
  it('is removed once the confirm has made it a draft attachment', async () => {
    const confirmed = confirmTheTestAnswers();
    renderBoardComposer();
    await pickFileUntilItsConfirm();

    await pressCancel();
    await act(async () => confirmed.resolve(CONFIRMED));

    await finishedWithNothingAttached();
    expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]);
  });

  it('has nothing removed when the confirm fails', async () => {
    const confirmed = confirmTheTestAnswers();
    renderBoardComposer();
    await pickFileUntilItsConfirm();

    await pressCancel();
    await act(async () => confirmed.resolve(NOT_ARRIVED));

    await finishedWithNothingAttached();
    expect(remove.mock.calls).toEqual([]);
  });

  it('is removed when the member left the board instead', async () => {
    const confirmed = confirmTheTestAnswers();
    const { leave } = renderBoardComposer();
    await pickFileUntilItsConfirm();

    leave();
    await act(async () => confirmed.resolve(CONFIRMED));

    await waitFor(() => expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]));
  });

  it('says why it could not be removed, and stays with a way to remove it', async () => {
    const confirmed = confirmTheTestAnswers();
    remove.mockResolvedValueOnce(NOT_REMOVED);
    renderBoardComposer();
    await pickFileUntilItsConfirm();
    await pressCancel();

    serveDraft(draftOf({ state: 'processing' }));
    await act(async () => confirmed.resolve(CONFIRMED));

    expect(await screen.findByRole('button', { name: 'Remove demo.mp3' })).toBeEnabled();
    expect(vi.mocked(toast.error).mock.calls).toEqual([[NOT_REMOVED.error]]);
  });
});

describe('a file cancelled once its confirm had answered', () => {
  it('is removed when it was cancelled while the draft attachment was read again', async () => {
    const read = Promise.withResolvers<BoardDraftState>();
    remove.mockImplementationOnce(async () => {
      serveDraft(NO_DRAFT);

      return REMOVED;
    });
    renderBoardComposer();
    await waitFor(() => expect(attachButton()).toBeEnabled());
    serveDraft(read.promise);
    await pickFile();
    await waitFor(() => expect(draftReads()).toBe(2));

    await pressCancel();
    await act(async () => read.resolve(draftOf({ state: 'processing' })));

    await waitFor(() => expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]));
    await finishedWithNothingAttached();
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
