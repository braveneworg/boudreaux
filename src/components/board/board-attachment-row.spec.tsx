/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { removeBoardDraftAction } from '@/lib/actions/board-attachment-actions';
import type { BoardDraftAttachment, BoardDraftState } from '@/lib/types/domain/board-attachment';

import { BoardAttachmentRow } from './board-attachment-row';

import type { BoardAttachmentUpload } from './use-board-attachment-upload';

const invalidateQueries = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));

const ID = 'c'.repeat(24);
const song = new File(['x'], 'demo.mp3', { type: 'audio/mpeg' });

const start = vi.fn(async () => undefined);
const dismiss = vi.fn();
const idle: BoardAttachmentUpload = { upload: null, error: null, start, dismiss };

const draftOf = (over: Partial<BoardDraftAttachment> = {}): BoardDraftAttachment => ({
  id: ID,
  kind: 'AUDIO',
  fileName: 'demo.mp3',
  state: 'ready',
  error: null,
  progress: null,
  ...over,
});
const holding = (over: Partial<BoardDraftAttachment> = {}): BoardDraftState => ({
  agreed: true,
  draft: draftOf(over),
});
const NOTHING: BoardDraftState = { agreed: true, draft: null };

const renderRow = (
  state: BoardDraftState | undefined = NOTHING,
  upload: Partial<BoardAttachmentUpload> = {},
  isHeld = false
) =>
  render(
    <BoardAttachmentRow
      state={state}
      readFailed={false}
      onReadAgain={vi.fn()}
      upload={{ ...idle, ...upload }}
      isHeld={isHeld}
    />
  );

const pick = (file: File = song): Promise<void> =>
  userEvent.upload(screen.getByLabelText('File to attach'), file);

const attachButton = (): HTMLElement | null =>
  screen.queryByRole('button', { name: 'Attach video or audio' });

beforeEach(() => {
  start.mockClear();
  dismiss.mockClear();
  invalidateQueries.mockClear();
  vi.mocked(toast.error).mockReset();
  vi.mocked(removeBoardDraftAction).mockReset();
});

describe('BoardAttachmentRow, with nothing attached', () => {
  it('offers to attach a file, and says how large one can be', () => {
    renderRow();

    expect(attachButton()).toBeEnabled();
    expect(
      screen.getByText('A video can be up to 500 MB. An audio file can be up to 50 MB.')
    ).toBeInTheDocument();
  });

  it('takes no file until it knows whether the member has one waiting', () => {
    // Rendered directly: passing undefined to the helper would take its default.
    render(
      <BoardAttachmentRow
        state={undefined}
        readFailed={false}
        onReadAgain={vi.fn()}
        upload={idle}
        isHeld={false}
      />
    );

    expect(attachButton()).toBeDisabled();
  });

  it('uploads the file a member who accepted the agreement picks', async () => {
    renderRow();

    await pick();

    expect(start.mock.calls).toEqual([[song, false]]);
  });

  it('says why the last file was not attached', () => {
    renderRow(NOTHING, { error: 'An audio file can be up to 50 MB.' });

    expect(screen.getByRole('alert')).toHaveTextContent('An audio file can be up to 50 MB.');
  });
});

describe('BoardAttachmentRow, for a member who has not accepted the upload agreement', () => {
  const NOT_AGREED: BoardDraftState = { agreed: false, draft: null };
  const question = (): Promise<HTMLElement> => screen.findByRole('alertdialog');

  it('asks them to accept it once they pick a file, and uploads nothing yet', async () => {
    renderRow(NOT_AGREED);

    await pick();

    expect(await question()).toHaveTextContent('Everything I post is my own');
    expect(start).not.toHaveBeenCalled();
  });

  it('uploads the file with their acceptance once they agree', async () => {
    renderRow(NOT_AGREED);
    await pick();

    await userEvent.click(
      within(await question()).getByRole('button', { name: 'Agree and attach' })
    );

    expect(start.mock.calls).toEqual([[song, true]]);
  });

  it('uploads nothing when they do not agree', async () => {
    renderRow(NOT_AGREED);
    await pick();

    await userEvent.click(within(await question()).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(start).not.toHaveBeenCalled();
  });
});

describe('BoardAttachmentRow, with a file on its way', () => {
  const uploading = { upload: { fileName: 'demo.mp3', fraction: 0.42 } };

  it('shows how much of it has been sent, and offers no second file', () => {
    renderRow(NOTHING, uploading);

    expect(screen.getByText('Uploading demo.mp3')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Uploaded' })).toHaveAttribute('value', '0.42');
    expect(attachButton()).not.toBeInTheDocument();
  });

  it('cancels it when asked', async () => {
    renderRow(NOTHING, uploading);

    await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));

    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});

describe('BoardAttachmentRow, with a draft', () => {
  const removeButton = (): HTMLElement | null =>
    screen.queryByRole('button', { name: 'Remove demo.mp3' });

  it.each([
    [
      'with how far along it is',
      { stage: 'encoding' as const, percent: 40, at: '' },
      'Processing demo.mp3: 40%.',
    ],
    ['when no figure is known', null, 'Processing demo.mp3.'],
  ])('says a draft is processing, %s', (_what, progress, text) => {
    renderRow(holding({ state: 'processing', progress }));

    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('offers neither a second file nor a removal while the draft is processing', () => {
    renderRow(holding({ state: 'processing' }));

    expect([attachButton(), removeButton()]).toEqual([null, null]);
  });

  it('says a ready draft goes with the next message', () => {
    renderRow(holding());

    expect(screen.getByRole('status')).toHaveTextContent(
      'demo.mp3 will be posted with your next message.'
    );
  });

  it('tells a member whose attachments are held that a moderator looks first', () => {
    renderRow(holding(), {}, true);

    expect(screen.getByRole('status')).toHaveTextContent(
      'A moderator will look at the message before anyone else can see it.'
    );
  });

  it('says why a draft could not be processed', () => {
    renderRow(holding({ state: 'failed', error: 'That video is longer than ten minutes.' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'demo.mp3: That video is longer than ten minutes.'
    );
  });

  it.each(['ready', 'failed'] as const)(
    'removes a %s draft, then reads it again',
    async (state) => {
      vi.mocked(removeBoardDraftAction).mockResolvedValueOnce({
        success: true,
        data: { attachmentId: ID },
      });
      renderRow(holding({ state, error: state === 'failed' ? 'Too long.' : null }));

      await userEvent.click(screen.getByRole('button', { name: 'Remove demo.mp3' }));

      await waitFor(() =>
        expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['board', 'draftAttachment'] }]])
      );
      expect(vi.mocked(removeBoardDraftAction).mock.calls).toEqual([[{ attachmentId: ID }]]);
    }
  );

  it('says why a draft could not be removed', async () => {
    vi.mocked(removeBoardDraftAction).mockResolvedValueOnce({
      success: false,
      error: 'Attachment not found.',
      code: 'NOT_FOUND',
    });
    renderRow(holding());

    await userEvent.click(screen.getByRole('button', { name: 'Remove demo.mp3' }));

    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([['Attachment not found.']])
    );
  });
});
