/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  grantBoardModeratorAction,
  removeBoardModeratorAction,
  restoreBoardMemberAction,
} from '@/lib/actions/board-moderation-actions';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { pressAndConfirm } from '@/test-utils/press-and-confirm';

import { boardModeratorFixture, boardRemovedMemberFixture } from './board-fixtures';
import { BoardModeratorControls } from './board-moderator-controls';

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  grantBoardModeratorAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const moderator = boardModeratorFixture;
const removed = boardRemovedMemberFixture;
const GRANTED = { success: true as const, data: { username: 'tapehiss' } };
const NOT_SENT = 'That did not go through. Check your connection and try again.';

const renderControls = (members: BoardMemberRow[] = []) =>
  render(<BoardModeratorControls members={members} />, { wrapper: createQueryWrapper() });

const makeModerator = async (typed: string): Promise<void> => {
  await userEvent.type(screen.getByLabelText('Username'), typed);
  await userEvent.click(screen.getByRole('button', { name: 'Make moderator' }));
};

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(grantBoardModeratorAction).mockReset();
  vi.mocked(removeBoardModeratorAction).mockReset();
  vi.mocked(restoreBoardMemberAction).mockReset();
});

describe('BoardModeratorControls', () => {
  it('says once it answers a click, so an end-to-end test can wait before it clicks', () => {
    const { container } = renderControls();

    expect(container.firstElementChild).toHaveAttribute('data-hydrated', 'true');
  });

  it('lists the moderators and the removed members it is given, each in its own list', () => {
    renderControls([moderator('tapehiss'), removed('rowdy')]);

    expect(
      within(screen.getByRole('list', { name: 'Moderators' })).getByText('tapehiss')
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Removed from the board' })).getByText('rowdy')
    ).toBeInTheDocument();
  });

  describe('making a moderator', () => {
    it('asks for the user by username, without the @ a pasted one carries', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce(GRANTED);
      renderControls();

      await makeModerator('  @tapehiss ');

      expect(vi.mocked(grantBoardModeratorAction).mock.calls).toEqual([[{ username: 'tapehiss' }]]);
    });

    it('says it is done, empties the field and reads the list again', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce(GRANTED);
      renderControls();

      await makeModerator('tapehiss');

      await waitFor(() =>
        expect(vi.mocked(toast.success).mock.calls).toEqual([['tapehiss is now a moderator.']])
      );
      expect(screen.getByLabelText('Username')).toHaveValue('');
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('says under the field why the user could not be made one', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce({
        success: false,
        code: 'INVALID_INPUT',
        error: 'No user has that username.',
      });
      renderControls();

      await makeModerator('nobody');

      expect(await screen.findByRole('alert')).toHaveTextContent('No user has that username.');
      expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(
        'No user has that username.'
      );
      expect(refresh).not.toHaveBeenCalled();
    });

    it('clears the reason once the admin types again', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce({
        success: false,
        code: 'INVALID_INPUT',
        error: 'No user has that username.',
      });
      renderControls();
      await makeModerator('nobody');
      await screen.findByRole('alert');

      await userEvent.type(screen.getByLabelText('Username'), 'x');

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('asks for a username when none was typed, and asks the server nothing', async () => {
      renderControls();

      await makeModerator('   ');

      expect(await screen.findByRole('alert')).toHaveTextContent('Enter a username.');
      expect(grantBoardModeratorAction).not.toHaveBeenCalled();
    });

    it('says so under the field, and frees its buttons, when the request never arrived', async () => {
      vi.mocked(grantBoardModeratorAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));
      renderControls([moderator('dustjacket')]);

      await makeModerator('tapehiss');

      expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
      expect(screen.getByRole('button', { name: 'Make moderator' })).toBeEnabled();
      expect(
        screen.getByRole('button', { name: 'Remove dustjacket as a moderator' })
      ).toBeEnabled();
    });
  });

  describe('taking the role back', () => {
    it('returns the moderator to a member, says so and reads the list again', async () => {
      vi.mocked(removeBoardModeratorAction).mockResolvedValueOnce({
        success: true,
        data: { username: 'tapehiss' },
      });
      renderControls([moderator('tapehiss')]);

      await pressAndConfirm('Remove tapehiss as a moderator', 'Remove moderator');

      expect(vi.mocked(removeBoardModeratorAction).mock.calls).toEqual([
        [{ username: 'tapehiss' }],
      ]);
      await waitFor(() =>
        expect(vi.mocked(toast.success).mock.calls).toEqual([
          ['tapehiss is no longer a moderator.'],
        ])
      );
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('says why it could not', async () => {
      vi.mocked(removeBoardModeratorAction).mockResolvedValueOnce({
        success: false,
        code: 'INVALID_INPUT',
        error: 'That user is not a moderator.',
      });
      renderControls([moderator('tapehiss')]);

      await pressAndConfirm('Remove tapehiss as a moderator', 'Remove moderator');

      await waitFor(() =>
        expect(vi.mocked(toast.error).mock.calls).toEqual([['That user is not a moderator.']])
      );
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it('says a list’s change did not go through, and frees its buttons, when the request never arrived', async () => {
    vi.mocked(removeBoardModeratorAction).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderControls([moderator('tapehiss')]);
    const remove = screen.getByRole('button', { name: 'Remove tapehiss as a moderator' });

    await pressAndConfirm('Remove tapehiss as a moderator', 'Remove moderator');

    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[NOT_SENT]]));
    expect(remove).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  describe('the members removed from the board', () => {
    it('lets one back by their id, says so and reads the list again', async () => {
      vi.mocked(restoreBoardMemberAction).mockResolvedValueOnce({
        success: true,
        data: { userId: 'id-rowdy' },
      });
      renderControls([removed('rowdy')]);

      await userEvent.click(screen.getByRole('button', { name: 'Let rowdy back on the board' }));

      expect(vi.mocked(restoreBoardMemberAction).mock.calls).toEqual([[{ userId: 'id-rowdy' }]]);
      await waitFor(() =>
        expect(vi.mocked(toast.success).mock.calls).toEqual([['rowdy is back on the board.']])
      );
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('lets back a member who has no username', async () => {
      vi.mocked(restoreBoardMemberAction).mockResolvedValueOnce({
        success: true,
        data: { userId: 'id-9' },
      });
      renderControls([removed(null, 'id-9')]);

      await userEvent.click(
        screen.getByRole('button', { name: 'Let this member back on the board' })
      );

      await waitFor(() =>
        expect(vi.mocked(toast.success).mock.calls).toEqual([['This member is back on the board.']])
      );
    });

    it('says why it could not', async () => {
      vi.mocked(restoreBoardMemberAction).mockResolvedValueOnce({
        success: false,
        code: 'INVALID_INPUT',
        error: 'That member is not removed from the board.',
      });
      renderControls([removed('rowdy')]);

      await userEvent.click(screen.getByRole('button', { name: 'Let rowdy back on the board' }));

      await waitFor(() =>
        expect(vi.mocked(toast.error).mock.calls).toEqual([
          ['That member is not removed from the board.'],
        ])
      );
    });
  });
});
