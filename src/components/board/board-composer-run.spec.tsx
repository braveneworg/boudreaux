/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  confirmBoardUploadAction,
  removeBoardDraftAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import { putWithProgress } from '@/lib/utils/put-with-progress';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';
import {
  DRAFT_ID,
  composerField,
  draftOf,
  draftReads,
  installBoardComposerServer,
  pickFile,
  renderBoardComposer,
  serveDraft,
  writeAndSend,
} from '@/test-utils/board-composer-scene';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { boardMessageFixture } from './board-fixtures';

/**
 * The composer's four actions when the request never arrives, and what a
 * post reads again: a message, the two steps of an upload that are Server
 * Actions, and the removal of a draft attachment. What the composer does
 * with their answers is in the other `board-composer-*.spec.tsx`.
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

const post = vi.mocked(postBoardMessageAction);
const request = vi.mocked(requestBoardUploadAction);
const confirm = vi.mocked(confirmBoardUploadAction);
const remove = vi.mocked(removeBoardDraftAction);
const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';
const OFFLINE = new TypeError('Failed to fetch');
const TARGET = { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' };

const errorToasts = (): unknown[][] => vi.mocked(toast.error).mock.calls;

installBoardComposerServer();

beforeEach(() => {
  [post, request, confirm, remove].forEach((action) => action.mockReset());
  vi.mocked(putWithProgress).mockReset().mockResolvedValue(undefined);
  vi.mocked(toast.error).mockReset();
});

describe('the composer when a request never arrives', () => {
  it('says under the field that the board could not be reached, and in no toast', async () => {
    post.mockRejectedValueOnce(OFFLINE);
    renderBoardComposer();

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_REACHED);
    expect(errorToasts()).toEqual([]);
  });

  it('tells a member whose page is older than the deploy to reload, under the field and in one toast', async () => {
    post.mockRejectedValueOnce(staleActionError());
    renderBoardComposer();

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent(STALE_PAGE_MESSAGE);
    expect(errorToasts()).toEqual([reloadToastCall()]);
  });

  it('says so under the bar when asking where to put a file never arrived, and reads the draft attachment again', async () => {
    request.mockRejectedValueOnce(OFFLINE);
    renderBoardComposer();

    await pickFile();

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_REACHED);
    await waitFor(() => expect(draftReads()).toBe(2));
    expect([errorToasts(), vi.mocked(putWithProgress).mock.calls]).toEqual([[], []]);
  });

  it('says so under the bar when confirming a file never arrived, and reads the draft attachment again', async () => {
    request.mockResolvedValueOnce({ success: true, data: TARGET });
    confirm.mockRejectedValueOnce(OFFLINE);
    renderBoardComposer();

    await pickFile();

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_REACHED);
    await waitFor(() => expect(draftReads()).toBe(2));
    expect(errorToasts()).toEqual([]);
  });

  it('says so in a toast when removing a draft attachment never arrived, and reads it again', async () => {
    remove.mockRejectedValueOnce(OFFLINE);
    serveDraft(draftOf());
    renderBoardComposer();
    await composerField();

    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));

    await waitFor(() => expect(errorToasts()).toEqual([[NOT_REACHED]]));
    await waitFor(() => expect(draftReads()).toBe(2));
  });
});

describe('the composer once a message is posted', () => {
  it('reads the board again, the draft attachment with it', async () => {
    post.mockResolvedValueOnce({ success: true, data: boardMessageFixture() });
    serveDraft(draftOf({ id: DRAFT_ID }));
    renderBoardComposer();
    await screen.findByRole('button', { name: 'Remove demo.mp3' });
    const before = draftReads();

    await writeAndSend();

    await waitFor(() => expect(draftReads()).toBe(before + 1));
  });
});
