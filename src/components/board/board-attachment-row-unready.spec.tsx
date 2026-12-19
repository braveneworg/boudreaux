/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { BoardDraftState } from '@/lib/types/domain/board-attachment';

import { BoardAttachmentRow } from './board-attachment-row';

import type { BoardAttachmentUpload } from './use-board-attachment-upload';

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-attachment-actions', () => ({
  requestBoardUploadAction: vi.fn(),
  confirmBoardUploadAction: vi.fn(),
  removeBoardDraftAction: vi.fn(),
}));

const GOES_WITHOUT = 'A message you post before it is ready goes without it.';
const NOTHING: BoardDraftState = { agreed: true, draft: null };
const holding = (state: 'processing' | 'ready' | 'failed'): BoardDraftState => ({
  agreed: true,
  draft: {
    id: 'c'.repeat(24),
    kind: 'AUDIO',
    fileName: 'demo.mp3',
    state,
    error: null,
    progress: null,
  },
});
const idle: BoardAttachmentUpload = {
  upload: null,
  error: null,
  start: vi.fn(async () => undefined),
  dismiss: vi.fn(),
};
const onReadAgain = vi.fn();

interface RowCase {
  state?: BoardDraftState;
  upload?: Partial<BoardAttachmentUpload>;
  readFailed?: boolean;
}

const renderRow = ({ state, upload = {}, readFailed = false }: RowCase) =>
  render(
    <BoardAttachmentRow
      state={state}
      readFailed={readFailed}
      onReadAgain={onReadAgain}
      upload={{ ...idle, ...upload }}
      isHeld={false}
    />
  );

describe('BoardAttachmentRow, with a file that is not ready', () => {
  it('tells a member whose file is on its way that a message goes without it', () => {
    renderRow({ state: NOTHING, upload: { upload: { fileName: 'demo.mp3', fraction: 0.4 } } });

    expect(screen.getByText(GOES_WITHOUT)).toBeInTheDocument();
  });

  it('tells a member whose draft is processing that a message goes without it', () => {
    renderRow({ state: holding('processing') });

    expect(screen.getByRole('status')).toHaveTextContent(`Processing demo.mp3. ${GOES_WITHOUT}`);
  });

  it.each(['ready', 'failed'] as const)('says no such thing of a %s draft', (state) => {
    renderRow({ state: holding(state) });

    expect(screen.queryByText(GOES_WITHOUT, { exact: false })).not.toBeInTheDocument();
  });
});

describe('BoardAttachmentRow, when the draft could not be read', () => {
  it('says so', () => {
    renderRow({ readFailed: true });

    expect(screen.getByRole('alert')).toHaveTextContent('Your attachment could not be read.');
  });

  it('offers no file to attach', () => {
    renderRow({ readFailed: true });

    expect(screen.queryByRole('button', { name: 'Attach video or audio' })).not.toBeInTheDocument();
  });

  it('reads it again on request', async () => {
    renderRow({ readFailed: true });

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onReadAgain).toHaveBeenCalledTimes(1);
  });

  it('still offers a file when it read earlier that none is waiting', () => {
    renderRow({ state: NOTHING, readFailed: true });

    expect(screen.getByRole('button', { name: 'Attach video or audio' })).toBeEnabled();
  });

  it('keeps showing a draft it read before a later read failed', () => {
    renderRow({ state: holding('ready'), readFailed: true });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
