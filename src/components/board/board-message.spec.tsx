/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { voteBoardMessageAction } from '@/lib/actions/board-actions';
import {
  decideBoardMessageAction,
  kickBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import type { BoardMessageView, BoardViewer } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';
import { reloadToastCall, staleActionError } from '@/test-utils/stale-action-error';

import { ANN, MESSAGE_ID, boardMessageFixture, boardViewerFixture } from './board-fixtures';
import { BoardMessage } from './board-message';

vi.mock('@/lib/actions/board-actions', () => ({ voteBoardMessageAction: vi.fn() }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  decideBoardMessageAction: vi.fn(),
  kickBoardMemberAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));

const moderator = boardViewerFixture({ isModerator: true });

const vote = vi.mocked(voteBoardMessageAction);
const decide = vi.mocked(decideBoardMessageAction);
const kick = vi.mocked(kickBoardMemberAction);

const renderMessage = (
  overrides: Partial<BoardMessageView> = {},
  viewer: BoardViewer | null = boardViewerFixture()
) =>
  render(
    <BoardMessage message={boardMessageFixture(overrides)} viewer={viewer} variant="message" />,
    { wrapper: createQueryWrapper() }
  );

beforeEach(() => {
  [vote, decide, kick].forEach((action) => action.mockReset());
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

  it('plays what a message was posted with, under its words', () => {
    renderMessage({
      attachment: {
        id: 'a1',
        kind: 'AUDIO',
        url: 'https://cdn.example/media/submissions/u1/a1/copy.mp3',
        posterUrl: null,
        durationSeconds: 61,
      },
    });

    expect(within(screen.getByRole('article')).getByLabelText('Audio from ann')).toHaveAttribute(
      'src',
      'https://cdn.example/media/submissions/u1/a1/copy.mp3'
    );
  });

  it('shows no player for a message posted with nothing', () => {
    renderMessage();

    expect(screen.queryByLabelText(/^(Audio|Video) from/)).not.toBeInTheDocument();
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
    vote.mockResolvedValueOnce({ success: true, data: { upCount: 0, downCount: 1, myVote: -1 } });
    renderMessage();

    await userEvent.click(screen.getByRole('button', { name: 'Thumbs down, 0' }));

    expect(vote.mock.calls).toEqual([[{ messageId: MESSAGE_ID, value: -1 }]]);
  });

  it('says why a vote was refused', async () => {
    vote.mockResolvedValueOnce({
      success: false,
      error: 'That message is gone.',
      code: 'NOT_FOUND',
    });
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
    expect(vote).not.toHaveBeenCalled();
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
    kick.mockResolvedValueOnce({ success: true, data: { userId: ANN.id } });
    renderMessage({}, moderator);

    await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove ann from the board?' });
    expect(dialog).toHaveTextContent(
      'They will not be able to post, and every message they wrote will be hidden.'
    );
    expect(kick).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove from the board' }));

    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['ann was removed from the board.']])
    );
    expect(kick.mock.calls).toEqual([[{ userId: ANN.id }]]);
  });

  it('says why a removal was refused', async () => {
    kick.mockResolvedValueOnce({
      success: false,
      error: 'A moderator cannot be removed.',
      code: 'FORBIDDEN',
    });
    renderMessage({}, moderator);

    await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from the board' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A moderator cannot be removed.'));
  });

  describe('on a page older than the deploy, which the reload toast alone says', () => {
    it('says it once for a vote', async () => {
      vote.mockRejectedValueOnce(staleActionError());
      renderMessage();

      await userEvent.click(screen.getByRole('button', { name: 'Thumbs up, 0' }));

      await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]));
    });

    it('says it once for a decision on a held message', async () => {
      decide.mockRejectedValueOnce(staleActionError());
      renderMessage({ status: 'HELD', hasLink: true }, moderator);

      await pressAndConfirm('Approve', 'Approve');

      await waitFor(() => expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled());
      expect(vi.mocked(toast.error).mock.calls).toEqual([reloadToastCall()]);
    });

    it('says it once for a removal, and says nobody was removed', async () => {
      kick.mockRejectedValueOnce(staleActionError());
      renderMessage({}, moderator);

      await userEvent.click(screen.getByRole('button', { name: 'Kick ann from the board' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Remove from the board' }));

      // The question goes once the removal has ended, and with it anything it had to say.
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect([vi.mocked(toast.error).mock.calls, vi.mocked(toast.success).mock.calls]).toEqual([
        [reloadToastCall()],
        [],
      ]);
    });
  });
});
