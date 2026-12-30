/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { act, fireEvent, screen, within } from '@testing-library/react';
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

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const searchField = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search topics' });

beforeEach(() => {
  vi.mocked(useInfiniteBoardTopicsQuery).mockReturnValue(NO_BOARD_TOPICS as never);
});

describe('BoardTopicsPanel, what shuts the moderator menu', () => {
  it('shuts when one of its rows is chosen, so it does not stay over the topics', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    const opened = await openBoardModeratorMenu();

    await userEvent.click(within(opened).getByRole('link', { name: 'Who can attach' }));

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('shuts when the row chosen is a page off the board', async () => {
    renderBoardTopicsPanel(adminOnBoard());
    const opened = await openBoardModeratorMenu();
    const row = within(opened).getByRole('link', { name: 'Moderators' });
    // The page is not left: a spec has nowhere to go.
    row.addEventListener('click', (event) => event.preventDefault());

    await userEvent.click(row);

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it.each(['Who can attach', 'Moderators'])(
    'stays open when the row %s is opened in a new tab, which leaves the reader here',
    async (name) => {
      renderBoardTopicsPanel(adminOnBoard());
      const opened = await openBoardModeratorMenu();
      const row = within(opened).getByRole('link', { name });
      row.addEventListener('click', (event) => event.preventDefault());

      fireEvent.click(row, { ctrlKey: true });

      expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'true');
    }
  );

  it('gives the focus to its button when the row that has it is chosen, or it would go with the row', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    const opened = await openBoardModeratorMenu();
    act(() => within(opened).getByRole('link', { name: 'Who can attach' }).focus());

    await userEvent.keyboard('{Enter}');

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(boardModeratorMenuButton()).toHaveFocus();
  });

  it('shuts on Escape and gives the focus on a row back to its button', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    const opened = await openBoardModeratorMenu();
    await userEvent.tab();
    expect(within(opened).getByRole('link', { name: /^Awaiting approval/ })).toHaveFocus();

    await userEvent.keyboard('{Escape}');

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(boardModeratorMenuButton()).toHaveFocus();
  });

  it('shuts on Escape and leaves the focus where it is when it is not in the menu', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    act(() => searchField().focus());
    // As in a browser that does not focus a button it is pressed on.
    fireEvent.click(boardModeratorMenuButton());
    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{Escape}');

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(searchField()).toHaveFocus();
  });

  it('stays open while the reader moves through its rows', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    const opened = await openBoardModeratorMenu();

    await userEvent.tab();

    expect(within(opened).getByRole('link', { name: /^Awaiting approval/ })).toHaveFocus();
    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'true');
  });

  it('shuts when the reader presses outside it', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    await openBoardModeratorMenu();

    await userEvent.click(screen.getByRole('heading', { level: 2, name: 'Topics' }));

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('shuts when the focus leaves it, so it never covers what has the focus', async () => {
    renderBoardTopicsPanel(moderatorOnBoard());
    await openBoardModeratorMenu();

    act(() => searchField().focus());

    expect(boardModeratorMenuButton()).toHaveAttribute('aria-expanded', 'false');
  });
});
