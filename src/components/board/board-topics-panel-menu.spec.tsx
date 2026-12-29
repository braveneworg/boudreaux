/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import {
  NO_BOARD_TOPICS,
  adminOnBoard,
  boardModeratorMenuButton,
  moderatorOnBoard,
  openBoardModeratorMenu,
  renderBoardTopicsPanel,
} from '@/test-utils/board-topics-panel-scene';

import { TOPIC_ID, boardViewerStateFixture } from './board-fixtures';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

beforeEach(() => {
  vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(NO_BOARD_TOPICS as never);
});

// What shuts the menu is in `board-topics-panel-menu-shuts.spec.tsx`.
describe('BoardTopicsPanel, the moderator menu', () => {
  it('gives a member no menu: the announcements are a row of their own', () => {
    renderBoardTopicsPanel(boardViewerStateFixture());

    expect(screen.queryByRole('button', { name: /^Moderator menu/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Announcements' })).toBeInTheDocument();
  });

  it('gives no menu to a reader the board has not been told of yet', () => {
    renderBoardTopicsPanel(undefined);

    expect(screen.queryByRole('button', { name: /^Moderator menu/ })).not.toBeInTheDocument();
  });

  it('keeps a moderator’s rows in a menu that is shut until asked for', () => {
    renderBoardTopicsPanel(moderatorOnBoard());

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('link', { name: /Announcements|Awaiting approval|Who can attach/ })
    ).not.toBeInTheDocument();
  });

  it('gives the menu to an admin too', () => {
    renderBoardTopicsPanel(adminOnBoard());

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens at a press of its button, which says what it opened', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());

    const opened = await openBoardModeratorMenu();

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'true');
    expect(
      document.getElementById(boardModeratorMenuButton().getAttribute('aria-controls') ?? '')
    ).toContainElement(opened);
  });

  it('shuts at the next press of its button', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    await openBoardModeratorMenu();

    await userEvent.click(boardModeratorMenuButton());

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Moderator menu' })).not.toBeInTheDocument();
  });

  it('holds every row for an admin, from the announcements to the reported members', async () => {
    renderBoardTopicsPanel(adminOnBoard());

    const opened = await openBoardModeratorMenu();

    expect(
      within(opened)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      `/community?topic=${TOPIC_ID}&view=announcements`,
      `/community?topic=${TOPIC_ID}&view=held`,
      `/community?topic=${TOPIC_ID}&view=attaching`,
      '/community/archive',
      '/community/removed-members',
      '/admin/community/moderators',
      '/admin/community/reported-members',
    ]);
  });

  it('holds no admin page for a moderator who is not an admin: those pages are an admin’s', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());

    const opened = await openBoardModeratorMenu();

    expect(
      within(opened)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual([
      `/community?topic=${TOPIC_ID}&view=announcements`,
      `/community?topic=${TOPIC_ID}&view=held`,
      `/community?topic=${TOPIC_ID}&view=attaching`,
      '/community/archive',
      '/community/removed-members',
    ]);
  });

  it('counts the messages awaiting approval on their row', async () => {
    renderBoardTopicsPanel(moderatorOnBoard({ heldMessages: 2 }));

    const opened = await openBoardModeratorMenu();

    expect(
      within(opened).getByRole('link', { name: 'Awaiting approval, 2 messages' })
    ).toBeInTheDocument();
  });

  it('marks the row of the view that is open', async () => {
    renderBoardTopicsPanel(moderatorOnBoard(), 'attaching');

    const opened = await openBoardModeratorMenu();

    expect(within(opened).getByRole('link', { name: 'Who can attach' })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('says on its button what waits inside, which a shut menu would hide', () => {
    renderBoardTopicsPanel(moderatorOnBoard({ heldMessages: 2, unreadAnnouncements: 3 }));

    const button = screen.getByRole('button', {
      name: 'Moderator menu, 2 awaiting approval, 3 unread announcements',
    });
    expect(within(button).getByText('5')).toHaveAttribute('aria-hidden', 'true');
  });

  it('counts one unread announcement as one', () => {
    renderBoardTopicsPanel(moderatorOnBoard({ unreadAnnouncements: 1 }));

    expect(
      screen.getByRole('button', { name: 'Moderator menu, 1 unread announcement' })
    ).toBeInTheDocument();
  });

  it('counts nothing on its button when nothing waits', () => {
    renderBoardTopicsPanel(moderatorOnBoard());

    expect(screen.getByRole('button', { name: 'Moderator menu' })).toHaveTextContent('');
  });
});
