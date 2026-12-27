/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  removeBoardDraftAction,
  requestBoardUploadAction,
} from '@/lib/actions/board-attachment-actions';
import type * as PutWithProgress from '@/lib/utils/put-with-progress';
import {
  DRAFT_ID,
  NO_DRAFT,
  READ_FAILS,
  attachButton,
  composerField,
  draftOf,
  draftReads,
  installBoardComposerServer,
  pickFile,
  pickFileThatStaysOnItsWay,
  renderBoardComposer,
  serveDraft,
} from '@/test-utils/board-composer-scene';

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

const remove = vi.mocked(removeBoardDraftAction);
const GOES_WITHOUT = 'A message you post before it is ready goes without it.';
const READ_FAILED = 'Your attachment could not be read.';
const REMOVED = { success: true as const, data: { attachmentId: DRAFT_ID } };
const NOT_FOUND = {
  success: false as const,
  error: 'Attachment not found.',
  code: 'NOT_FOUND' as const,
};

const removeButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Remove demo.mp3' });

/** Open the board on a member whose draft attachment the server answers as given. */
const openWith = async (...[answer]: Parameters<typeof serveDraft>) => {
  serveDraft(answer);
  const board = renderBoardComposer();
  await composerField();

  return board;
};

installBoardComposerServer();

beforeEach(() => {
  remove.mockReset().mockResolvedValue(REMOVED);
  vi.mocked(toast.error).mockReset();
  vi.mocked(requestBoardUploadAction).mockReset();
});

describe('the composer of a member whose file is not ready', () => {
  it('tells them that a message goes without the file on its way', async () => {
    vi.mocked(requestBoardUploadAction).mockResolvedValueOnce({
      success: true,
      data: { uploadUrl: 'https://uploads.example/put', uploadKey: 'uploads/u1/key' },
    });
    await openWith(NO_DRAFT);

    await pickFileThatStaysOnItsWay();

    expect(screen.getByText(GOES_WITHOUT)).toBeInTheDocument();
  });

  it('tells them that a message goes without the draft that is processing', async () => {
    await openWith(draftOf({ state: 'processing' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      `Processing demo.mp3. ${GOES_WITHOUT}`
    );
  });

  it.each(['ready', 'failed'] as const)('says no such thing of a %s draft', async (state) => {
    await openWith(draftOf({ state }));
    await screen.findByRole('button', { name: 'Remove demo.mp3' });

    expect(screen.queryByText(GOES_WITHOUT, { exact: false })).not.toBeInTheDocument();
  });
});

describe('the composer, when the draft attachment could not be read', () => {
  it('says so, and offers no file to attach', async () => {
    await openWith(READ_FAILS);

    expect(await screen.findByRole('alert')).toHaveTextContent(READ_FAILED);
    expect(attachButton()).not.toBeInTheDocument();
  });

  it('reads it again on request', async () => {
    await openWith(READ_FAILS);
    serveDraft(NO_DRAFT);

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(draftReads()).toBe(2);
  });

  it('still offers a file when it read earlier that none is waiting', async () => {
    vi.mocked(requestBoardUploadAction).mockResolvedValueOnce({
      success: false,
      error: 'Uploads are closed for now.',
      code: 'INVALID_INPUT',
    });
    await openWith(NO_DRAFT);
    serveDraft(READ_FAILS);

    // A file the server will not take: the composer reads the draft again, and that read fails.
    await pickFile();
    await waitFor(() => expect(draftReads()).toBe(2));

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(screen.queryByText(READ_FAILED)).not.toBeInTheDocument();
  });

  it('keeps showing a draft it read before a later read failed', async () => {
    remove.mockResolvedValueOnce(NOT_FOUND);
    await openWith(draftOf());
    serveDraft(READ_FAILS);

    // A removal the server refuses: the composer reads the draft again, and that read fails.
    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));
    await waitFor(() => expect(draftReads()).toBe(2));

    await waitFor(() => expect(removeButton()).toBeEnabled());
    expect(screen.queryByText(READ_FAILED)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'demo.mp3 will be posted with your next message.'
    );
  });
});
