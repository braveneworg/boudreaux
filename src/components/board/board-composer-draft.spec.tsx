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
  READ_WAITS,
  attachButton,
  composerField,
  draftOf,
  draftReads,
  installBoardComposerServer,
  memberWhoAttaches,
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

const remove = vi.mocked(removeBoardDraftAction);
const HELD_NOTE = 'A moderator will look at the message before anyone else can see it.';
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

/** The composer's interface asked to remove, which no control on the bar does with no draft. */
const RemoveAnyway = () => {
  const attachment = useBoardComposerAttachment();

  return (
    <button type="button" onClick={() => attachment?.remove()}>
      Remove anyway
    </button>
  );
};

installBoardComposerServer();

beforeEach(() => {
  remove.mockReset().mockResolvedValue(REMOVED);
  vi.mocked(toast.error).mockReset();
  vi.mocked(requestBoardUploadAction).mockReset();
});

describe('the composer of a member with nothing attached', () => {
  it('offers to attach a file under the field, and says how large one can be', async () => {
    await openWith(NO_DRAFT);

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(screen.getByText('Video up to 500 MB. Audio up to 50 MB.')).toBeInTheDocument();
  });

  it('removes nothing when asked to', async () => {
    serveDraft(NO_DRAFT);
    renderBoardComposer({ beside: <RemoveAnyway /> });
    await waitFor(() => expect(attachButton()).toBeEnabled());

    await userEvent.click(screen.getByRole('button', { name: 'Remove anyway' }));

    expect(remove).not.toHaveBeenCalled();
    expect(draftReads()).toBe(1);
  });

  it('takes no file until it knows whether the member has one waiting', async () => {
    await openWith(READ_WAITS);

    expect(attachButton()).toBeDisabled();
  });
});

describe('the composer of a member with a draft attachment', () => {
  it.each([
    [
      'with how far along it is',
      { stage: 'encoding' as const, percent: 40, at: '' },
      'Processing demo.mp3: 40%.',
    ],
    ['when no figure is known', null, 'Processing demo.mp3.'],
  ])('says it is processing, %s', async (_what, progress, text) => {
    await openWith(draftOf({ state: 'processing', progress }));

    expect(await screen.findByRole('status')).toHaveTextContent(text);
  });

  it('offers its removal, and no second file, while it is processing', async () => {
    await openWith(draftOf({ state: 'processing' }));
    await screen.findByRole('status');

    expect(removeButton()).toBeEnabled();
    expect(attachButton()).toBeNull();
  });

  it('says a ready one goes with the next message', async () => {
    await openWith(draftOf());

    expect(await screen.findByRole('status')).toHaveTextContent(
      'demo.mp3 will be posted with your next message.'
    );
    expect(screen.getByRole('status')).not.toHaveTextContent(HELD_NOTE);
  });

  it('tells a member whose attachments are held that a moderator looks first', async () => {
    serveDraft(draftOf());
    renderBoardComposer({ viewerState: memberWhoAttaches('held') });

    expect(await screen.findByRole('status')).toHaveTextContent(HELD_NOTE);
  });

  it.each([
    ['as the server put it', 'That video is longer than ten minutes.'],
    ['in its own words when the server gave none', null],
  ])('says why one could not be processed, %s', async (_what, error) => {
    await openWith(draftOf({ state: 'failed', error }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `demo.mp3: ${error ?? 'It could not be processed.'}`
    );
  });

  it.each(['ready', 'failed'] as const)('removes a %s one, then reads it again', async (state) => {
    await openWith(draftOf({ state, error: state === 'failed' ? 'Too long.' : null }));
    serveDraft(NO_DRAFT);

    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]);
    expect(draftReads()).toBe(2);
  });

  it('removes one that is still processing', async () => {
    remove.mockImplementationOnce(async () => {
      serveDraft(NO_DRAFT);

      return REMOVED;
    });
    await openWith(draftOf({ state: 'processing' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));

    await waitFor(() => expect(attachButton()).toBeEnabled());
    expect(remove.mock.calls).toEqual([[{ attachmentId: DRAFT_ID }]]);
  });

  it('takes no second press while it is being removed', async () => {
    remove.mockImplementationOnce(() => new Promise(() => undefined));
    await openWith(draftOf());

    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));

    expect(removeButton()).toBeDisabled();
  });

  it('says why one could not be removed, and reads it again all the same', async () => {
    remove.mockResolvedValueOnce(NOT_FOUND);
    await openWith(draftOf());

    await userEvent.click(await screen.findByRole('button', { name: 'Remove demo.mp3' }));

    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([['Attachment not found.']])
    );
    await waitFor(() => expect(draftReads()).toBe(2));
  });
});
