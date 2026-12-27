/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { postBoardMessageAction } from '@/lib/actions/board-actions';
import {
  composerField,
  installBoardComposerServer,
  memberWhoAttaches,
  renderBoardComposer,
  sendButton,
  writeAndSend,
} from '@/test-utils/board-composer-scene';

import { boardMessageFixture } from './board-fixtures';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('@/lib/actions/board-actions', () => ({ postBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({}));
vi.mock('@/lib/actions/board-attaching-actions', () => ({}));
vi.mock('@/lib/actions/board-attachment-actions', () => ({}));
vi.mock('@/lib/actions/submit-abuse-report-action', () => ({}));

const post = vi.mocked(postBoardMessageAction);
const WORDS = 'Your message contains “word”, which we don’t allow here.';
const REFUSED = {
  success: false as const,
  error: WORDS,
  code: 'INVALID_INPUT' as const,
  fieldErrors: { bodyHtml: [WORDS] },
  blockedLanguage: true as const,
};
const TITLE = 'Your post wasn’t sent';

installBoardComposerServer();

beforeEach(() => {
  post.mockReset().mockResolvedValue(REFUSED);
});

describe('a message refused for its language', () => {
  it('is answered with a warning that says why', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });

    await writeAndSend();

    const warning = await screen.findByRole('alertdialog', { name: TITLE });
    expect(warning).toHaveAccessibleDescription(WORDS);
  });

  it('goes with the board when the reader leaves while it is open', async () => {
    const { leave } = renderBoardComposer({ viewerState: memberWhoAttaches('never') });
    await writeAndSend();
    await screen.findByRole('alertdialog', { name: TITLE });

    leave();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('keeps what was written, and the reason beside it, once the warning is closed', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });
    await writeAndSend();
    const warning = await screen.findByRole('alertdialog', { name: TITLE });

    await userEvent.click(within(warning).getByRole('button', { name: 'Change it' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    const field = await composerField();
    expect(field).toHaveTextContent('@bo');
    await waitFor(() => expect(field).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent(WORDS);
  });

  it('warns again when it is sent again unchanged', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });
    await writeAndSend();
    await userEvent.click(await screen.findByRole('button', { name: 'Change it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());

    await userEvent.click(sendButton());

    expect(await screen.findByRole('alertdialog', { name: TITLE })).toBeInTheDocument();
  });

  it('is told from a refusal for anything else, which has no warning', async () => {
    post.mockResolvedValue({ success: false, error: 'Too fast.', code: 'LIMIT_EXCEEDED' });
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });

    await writeAndSend();

    expect(await screen.findByRole('alert')).toHaveTextContent('Too fast.');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('is no more once the message is changed and posted', async () => {
    renderBoardComposer({ viewerState: memberWhoAttaches('never') });
    await writeAndSend();
    await userEvent.click(await screen.findByRole('button', { name: 'Change it' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    post.mockResolvedValue({ success: true, data: boardMessageFixture() });

    await userEvent.click(sendButton());

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
