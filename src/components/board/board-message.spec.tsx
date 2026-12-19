/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';

import { ANN, MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessage } from './board-message';

const actions = vi.hoisted(() => ({ vote: vi.fn(), decide: vi.fn(), kick: vi.fn() }));

vi.mock('./use-board-actions', () => ({ useBoardActions: () => actions }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));

const moderator = boardViewerFixture({ isModerator: true });

/** What an action answers from a page older than the deploy; the reload toast has said it by then. */
const STALE = { success: false, error: STALE_PAGE_MESSAGE, code: 'STALE_PAGE' };

const renderMessage = (
  overrides: Partial<BoardMessageView> = {},
  viewer: BoardViewer | null = boardViewerFixture()
) =>
  render(
    <BoardMessage message={boardMessageFixture(overrides)} viewer={viewer} variant="message" />
  );

beforeEach(() => {
  Object.values(actions).forEach((action) => action.mockReset());
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.message).mockReset();
});

describe('BoardMessage', () => {
  it('shows who wrote it, when, and what they wrote', () => {
    renderMessage();

    const message = screen.getByRole('article');
    expect(within(message).getByText('ann')).toBeInTheDocument();
    expect(message.querySelector('time')).toHaveAttribute('datetime', '2026-12-17T15:33:00.000Z');
    expect(within(message).getByText('Rain damage is just provenance.')).toBeInTheDocument();
  });

  it('counts the votes and marks the reader’s own', () => {
    renderMessage({ upCount: 12, downCount: 1, myVote: 1 });

    expect(screen.getByRole('button', { name: 'Thumbs up, 12' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Thumbs down, 1' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('casts the vote that is pressed', async () => {
    actions.vote.mockResolvedValueOnce({ success: true, data: {} });
    renderMessage();

    await userEvent.click(screen.getByRole('button', { name: 'Thumbs down, 0' }));

    expect(actions.vote.mock.calls).toEqual([[{ messageId: MESSAGE_ID, value: -1 }]]);
  });

  it('says why a vote was refused', async () => {
    actions.vote.mockResolvedValueOnce({ success: false, error: 'That message is gone.' });
    renderMessage();

    await userEvent.click(screen.getByRole('button', { name: 'Thumbs up, 0' }));

    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([['That message is gone.']])
    );
  });

  it('tells a guest to sign in instead of casting their vote', async () => {
    renderMessage({}, null);

    await userEvent.click(screen.getByRole('button', { name: 'Thumbs up, 0' }));

    expect(vi.mocked(toast.message).mock.calls).toEqual([['Sign in to take part on the board.']]);
    expect(actions.vote).not.toHaveBeenCalled();
  });

  it('tells the author their held message is awaiting approval, and who can see it', () => {
    renderMessage(
      { status: 'HELD', hasLink: true },
      boardViewerFixture({ id: ANN.id, username: 'ann' })
    );

    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Has a link. Only you and moderators can see this until a moderator approves it.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thumbs up/ })).not.toBeInTheDocument();
  });

  it('lets a moderator approve a held message', async () => {
    actions.decide.mockResolvedValueOnce({ success: true, data: {} });
    renderMessage({ status: 'HELD', hasLink: true }, moderator);

    expect(
      screen.getByText(
        'Has a link. Only ann and moderators can see this until a moderator approves it.'
      )
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

    expect(actions.decide.mock.calls).toEqual([[{ messageId: MESSAGE_ID, status: 'APPROVED' }]]);
  });

  it('lets a moderator remove a held message, and says why when that fails', async () => {
    actions.decide.mockResolvedValueOnce({ success: false, error: 'That message is gone.' });
    renderMessage({ status: 'HELD', hasLink: true }, moderator);

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(actions.decide.mock.calls).toEqual([[{ messageId: MESSAGE_ID, status: 'REMOVED' }]]);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That message is gone.'));
  });

  it('tells the author a moderator did not approve their message', () => {
    renderMessage({ status: 'REMOVED' }, boardViewerFixture({ id: ANN.id, username: 'ann' }));

    expect(screen.getByText('Not approved')).toBeInTheDocument();
    expect(
      screen.getByText('A moderator did not approve this message. Only you can see it.')
    ).toBeInTheDocument();
  });

  it('leaves a placeholder for a hidden message, with no author and nothing to press', () => {
    renderMessage({ hidden: true, author: null, bodyHtml: '' }, moderator);

    expect(
      screen.getByText('This message is hidden: its author was removed from the board.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers a moderator the removal of the author, never of themselves', () => {
    const { unmount } = renderMessage({}, moderator);
    expect(screen.getByRole('button', { name: 'Kick ann from the board' })).toBeInTheDocument();
    unmount();

    renderMessage({}, boardViewerFixture({ id: ANN.id, username: 'ann', isModerator: true }));
    expect(screen.queryByRole('button', { name: /^Kick/ })).not.toBeInTheDocument();
  });

  it('offers a member no removal', () => {
    renderMessage();

    expect(screen.queryByRole('button', { name: /^Kick/ })).not.toBeInTheDocument();
  });

  it('removes the author only once the moderator confirms', async () => {
    actions.kick.mockResolvedValueOnce({ success: true, data: { userId: ANN.id } });
    renderMessage({}, moderator);

    await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove ann from the board?' });
    expect(dialog).toHaveTextContent(
      'They will not be able to post, and every message they wrote will be hidden.'
    );
    expect(actions.kick).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove from the board' }));

    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['ann was removed from the board.']])
    );
    expect(actions.kick.mock.calls).toEqual([[ANN.id]]);
  });

  it('says why a removal was refused', async () => {
    actions.kick.mockResolvedValueOnce({ success: false, error: 'A moderator cannot be removed.' });
    renderMessage({}, moderator);

    await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from the board' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A moderator cannot be removed.'));
  });

  describe('on a page older than the deploy, where the reload toast has already said so', () => {
    it('does not say it again for a vote', async () => {
      actions.vote.mockResolvedValueOnce(STALE);
      renderMessage();

      await userEvent.click(screen.getByRole('button', { name: 'Thumbs up, 0' }));

      await waitFor(() => expect(actions.vote).toHaveBeenCalledTimes(1));
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('does not say it again for a decision on a held message', async () => {
      actions.decide.mockResolvedValueOnce(STALE);
      renderMessage({ status: 'HELD', hasLink: true }, moderator);

      await userEvent.click(screen.getByRole('button', { name: 'Approve' }));

      await waitFor(() => expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled());
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('does not say it again for a removal', async () => {
      actions.kick.mockResolvedValueOnce(STALE);
      renderMessage({}, moderator);

      await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Remove from the board' }));

      await waitFor(() => expect(actions.kick).toHaveBeenCalledTimes(1));
      expect([vi.mocked(toast.error).mock.calls, vi.mocked(toast.success).mock.calls]).toEqual([
        [],
        [],
      ]);
    });
  });
});
