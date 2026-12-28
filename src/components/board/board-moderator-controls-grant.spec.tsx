/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import { grantBoardModeratorAction } from '@/lib/actions/board-moderation-actions';
import type { BoardMemberRow } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { boardModeratorFixture as moderator } from './board-fixtures';
import { BoardModeratorControls } from './board-moderator-controls';

/**
 * Making a user a moderator, named by their email or their username: what
 * the page asks, says and reads again. The lists and what they change are
 * in `board-moderator-controls.spec.tsx`.
 */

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

const grant = vi.mocked(grantBoardModeratorAction);
/** The email belongs to tapehiss: the answer names them, whatever was typed. */
const GRANTED = { success: true as const, data: { username: 'tapehiss' } };
const NOT_SENT = 'That did not go through. Check your connection and try again.';

const renderControls = (members: BoardMemberRow[] = []) =>
  render(<BoardModeratorControls members={members} />, { wrapper: createQueryWrapper() });

const makeModerator = async (typed: string): Promise<void> => {
  await userEvent.type(screen.getByLabelText('Email or username'), typed);
  await userEvent.click(screen.getByRole('button', { name: 'Make moderator' }));
};

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(toast.success).mockReset();
  grant.mockReset();
});

describe('BoardModeratorControls, making a moderator', () => {
  it.each([
    ['their username, without the @ a pasted one carries', '  @tapehiss ', 'tapehiss'],
    ['their email', ' tape@example.com ', 'tape@example.com'],
  ])('asks for the user by %s', async (_name, typed, emailOrUsername) => {
    grant.mockResolvedValueOnce(GRANTED);
    renderControls();

    await makeModerator(typed);

    expect(grant.mock.calls).toEqual([[{ emailOrUsername }]]);
  });

  it('says whose email it was, empties the field and reads the list again', async () => {
    grant.mockResolvedValueOnce(GRANTED);
    renderControls();

    await makeModerator('tape@example.com');

    await waitFor(() =>
      expect(vi.mocked(toast.success).mock.calls).toEqual([['tapehiss is now a moderator.']])
    );
    expect(screen.getByLabelText('Email or username')).toHaveValue('');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('says under the field why the user could not be made one', async () => {
    grant.mockResolvedValueOnce({
      success: false,
      code: 'INVALID_INPUT',
      error: 'No user has that username.',
    });
    renderControls();

    await makeModerator('nobody');

    expect(await screen.findByRole('alert')).toHaveTextContent('No user has that username.');
    expect(screen.getByLabelText('Email or username')).toHaveAccessibleDescription(
      'No user has that username.'
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it('clears the reason once the admin types again', async () => {
    grant.mockResolvedValueOnce({
      success: false,
      code: 'INVALID_INPUT',
      error: 'No user has that username.',
    });
    renderControls();
    await makeModerator('nobody');
    await screen.findByRole('alert');

    await userEvent.type(screen.getByLabelText('Email or username'), 'x');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks for an email or a username when none was typed, and asks the server nothing', async () => {
    renderControls();

    await makeModerator('   ');

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter an email or a username.');
    expect(grantBoardModeratorAction).not.toHaveBeenCalled();
  });

  it('says so under the field, and frees its buttons, when the request never arrived', async () => {
    grant.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderControls([moderator('dustjacket')]);

    await makeModerator('tapehiss');

    expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SENT);
    expect(screen.getByRole('button', { name: 'Make moderator' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove dustjacket as a moderator' })).toBeEnabled();
  });
});
