/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';

import {
  grantBoardModeratorAction,
  removeBoardModeratorAction,
} from '@/lib/actions/board-moderation-actions';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';
import { pendingAction, pressAndConfirm } from '@/test-utils/press-and-confirm';

import { boardModeratorFixture, boardRemovedMemberFixture } from './board-fixtures';
import { BoardModeratorControls } from './board-moderator-controls';

/**
 * A change to who moderates as it runs: what the page holds while it is on
 * its way, and the words of a refusal that says what is wrong with the
 * username. What the page shows, asks and reads again is in
 * `board-moderator-controls.spec.tsx`.
 */

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/actions/board-archive-actions', () => ({}));
vi.mock('@/lib/actions/board-moderation-actions', () => ({
  grantBoardModeratorAction: vi.fn(),
  removeBoardModeratorAction: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z') }));

const grant = vi.mocked(grantBoardModeratorAction);
const removeModerator = vi.mocked(removeBoardModeratorAction);
/** A refusal whose words for the username are not its own, as a Zod failure's are not. */
const NAMES_THE_USERNAME = {
  success: false as const,
  error: 'Check the highlighted fields and try again.',
  code: 'VALIDATION' as const,
  fieldErrors: { username: ['No member has that username.'] },
};

/** The same of the one field a user is made a moderator by. */
const NAMES_THE_FIELD = {
  ...NAMES_THE_USERNAME,
  fieldErrors: { emailOrUsername: ['Enter an email address or a username.'] },
};

/** Show the page with one moderator and one removed member. */
const renderControls = (): void => {
  render(
    <BoardModeratorControls
      members={[boardModeratorFixture('dustjacket'), boardRemovedMemberFixture('rowdy')]}
    />,
    { wrapper: createQueryWrapper() }
  );
};

/** Whether each of the page's three buttons is off. */
const off = (): boolean[] =>
  [
    screen.getByRole('button', { name: 'Make moderator' }),
    screen.getByRole('button', { name: 'Remove dustjacket as a moderator' }),
    screen.getByRole('button', { name: 'Let rowdy back on the board' }),
  ].map((button) => button.hasAttribute('disabled'));

beforeEach(() => {
  grant.mockReset();
  removeModerator.mockReset();
  vi.mocked(toast.error).mockReset();
});

describe('BoardModeratorControls, a change as it runs', () => {
  it('holds every button while a change is on its way, and frees them after', async () => {
    const { running, settle } = pendingAction();
    grant.mockReturnValueOnce(running.then(() => NAMES_THE_USERNAME));
    renderControls();

    await userEvent.type(screen.getByLabelText('Email or username'), 'tapehiss');
    await userEvent.click(screen.getByRole('button', { name: 'Make moderator' }));
    const onItsWay = off();
    settle();

    await waitFor(() => expect(off()).toEqual([false, false, false]));
    expect(onItsWay).toEqual([true, true, true]);
  });

  it('says under the field what the refusal said of it', async () => {
    grant.mockResolvedValueOnce(NAMES_THE_FIELD);
    renderControls();

    await userEvent.type(screen.getByLabelText('Email or username'), 'tapehiss');
    await userEvent.click(screen.getByRole('button', { name: 'Make moderator' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter an email address or a username.'
    );
  });

  it('says in the toast what the refusal said of the username, for a moderator not removed', async () => {
    removeModerator.mockResolvedValueOnce(NAMES_THE_USERNAME);
    renderControls();

    await pressAndConfirm('Remove dustjacket as a moderator', 'Remove moderator');

    await waitFor(() =>
      expect(vi.mocked(toast.error).mock.calls).toEqual([['No member has that username.']])
    );
  });
});
