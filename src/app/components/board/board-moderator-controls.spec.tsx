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

import { BoardModeratorControls } from './board-moderator-controls';

const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  grantBoardModeratorAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
  restoreBoardMemberAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const moderator = (username: string | null, userId = `id-${username}`): BoardMemberRow => ({
  userId,
  username,
  role: 'MODERATOR',
  removedAt: null,
});

const removed = (username: string | null, userId = `id-${username}`): BoardMemberRow => ({
  userId,
  username,
  role: 'MEMBER',
  removedAt: '2026-12-10T18:30:00.000Z',
});

const renderControls = (members: BoardMemberRow[] = []) =>
  render(<BoardModeratorControls members={members} />);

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

  describe('the moderators', () => {
    it('lists them, each with the way to take the role back', () => {
      renderControls([moderator('tapehiss'), moderator('dustjacket')]);

      const list = screen.getByRole('list', { name: 'Moderators' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(2);
      expect(
        within(list).getByRole('button', { name: 'Remove tapehiss as a moderator' })
      ).toBeEnabled();
    });

    it('says who moderates when there are none', () => {
      renderControls([removed('rowdy')]);

      expect(screen.getByText('No moderators yet. Admins moderate the board.')).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: 'Moderators' })).not.toBeInTheDocument();
    });

    it('names a moderator who has no username, and offers no button it could not carry out', () => {
      renderControls([moderator(null, 'id-1')]);

      const list = screen.getByRole('list', { name: 'Moderators' });
      expect(within(list).getByText('No username')).toBeInTheDocument();
      expect(within(list).queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('making a moderator', () => {
    it('asks for the user by username, without the @ a pasted one carries', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce({
        success: true,
        data: { username: 'tapehiss' },
      });
      renderControls();

      await makeModerator('  @tapehiss ');

      expect(vi.mocked(grantBoardModeratorAction).mock.calls).toEqual([[{ username: 'tapehiss' }]]);
    });

    it('says it is done, empties the field and reads the list again', async () => {
      vi.mocked(grantBoardModeratorAction).mockResolvedValueOnce({
        success: true,
        data: { username: 'tapehiss' },
      });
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

    it('asks for nothing when no username was typed', async () => {
      renderControls();

      await makeModerator('   ');

      expect(grantBoardModeratorAction).not.toHaveBeenCalled();
    });
  });

  describe('taking the role back', () => {
    it('returns the moderator to a member, says so and reads the list again', async () => {
      vi.mocked(removeBoardModeratorAction).mockResolvedValueOnce({
        success: true,
        data: { username: 'tapehiss' },
      });
      renderControls([moderator('tapehiss')]);

      await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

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

      await userEvent.click(screen.getByRole('button', { name: 'Remove tapehiss as a moderator' }));

      await waitFor(() =>
        expect(vi.mocked(toast.error).mock.calls).toEqual([['That user is not a moderator.']])
      );
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe('the members removed from the board', () => {
    it('lists them with the day they were removed', () => {
      renderControls([removed('rowdy')]);

      const list = screen.getByRole('list', { name: 'Removed from the board' });
      expect(within(list).getByText('rowdy')).toBeInTheDocument();
      expect(list.querySelector('time')).toHaveAttribute('datetime', '2026-12-10T18:30:00.000Z');
    });

    it('says nobody is removed when nobody is', () => {
      renderControls([moderator('tapehiss')]);

      expect(screen.getByText('Nobody is removed from the board.')).toBeInTheDocument();
    });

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
