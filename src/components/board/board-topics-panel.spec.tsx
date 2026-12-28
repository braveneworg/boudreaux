/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import type { BoardViewerState } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { BoardComposerProvider } from './board-composer';
import { BoardTopicsPanel } from './board-topics-panel';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const TOPIC_ID = 'c'.repeat(24);
const query = vi.mocked(useInfiniteBoardTopicsQuery);

const state = (overrides: Partial<BoardViewerState> = {}): BoardViewerState => ({
  viewer: {
    id: 'a'.repeat(24),
    username: 'ann',
    isAdmin: false,
    isModerator: false,
    isRemoved: false,
    attaches: 'never',
  },
  unreadAnnouncements: 0,
  heldMessages: 0,
  archivedCategories: [],
  ...overrides,
});

const moderator = (heldMessages: number): BoardViewerState => {
  const base = state({ heldMessages });

  return { ...base, viewer: base.viewer && { ...base.viewer, isModerator: true } };
};

const admin = (): BoardViewerState => {
  const base = state();

  return { ...base, viewer: base.viewer && { ...base.viewer, isAdmin: true, isModerator: true } };
};

const renderPanel = (
  viewerState: BoardViewerState | undefined = state(),
  view: 'announcements' | 'held' | 'attaching' | null = null,
  shownInOneColumn = true
) =>
  render(
    <BoardComposerProvider viewerState={viewerState}>
      <BoardTopicsPanel
        viewerState={viewerState}
        topicId={TOPIC_ID}
        openTopicId={TOPIC_ID}
        view={view}
        shownInOneColumn={shownInOneColumn}
      />
    </BoardComposerProvider>,
    { wrapper: createQueryWrapper() }
  );

beforeEach(() => {
  query.mockReset();
  query.mockReturnValue({
    data: { pages: [{ rows: [], nextSkip: null }] },
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
});

describe('BoardTopicsPanel', () => {
  // What a panel of the board is, shown or not, is `board-frame.spec.tsx`'s
  // to prove.
  it('is the board’s topics panel, shown where one column fits when it is the one to show', () => {
    renderPanel();

    expect(screen.getByRole('complementary', { name: 'Topics' })).not.toHaveClass('hidden');
  });

  it('is not drawn where one column fits when the messages are the one to show', () => {
    renderPanel(state(), null, false);

    expect(screen.getByRole('complementary', { name: 'Topics' })).toHaveClass('hidden', 'md:flex');
  });

  it('links to the announcements, keeping the open topic to come back to', () => {
    renderPanel();

    expect(screen.getByRole('link', { name: 'Announcements' })).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}&view=announcements`
    );
  });

  it('counts the announcements the reader has not opened', () => {
    renderPanel(state({ unreadAnnouncements: 3 }));

    expect(screen.getByRole('link', { name: 'Announcements, 3 unread' })).toBeInTheDocument();
    expect(screen.getByText('3 unread')).toBeInTheDocument();
  });

  it('marks the announcements while they are open', () => {
    renderPanel(state(), 'announcements');

    expect(screen.getByRole('link', { name: 'Announcements' })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('shows a moderator the messages awaiting approval', () => {
    renderPanel(moderator(2));

    expect(screen.getByRole('link', { name: 'Awaiting approval, 2 messages' })).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}&view=held`
    );
  });

  it('shows a moderator the way to who can attach', () => {
    renderPanel(moderator(0));

    expect(screen.getByRole('link', { name: 'Who can attach' })).toHaveAttribute(
      'href',
      `/community?topic=${TOPIC_ID}&view=attaching`
    );
  });

  it('marks who can attach while it is open', () => {
    renderPanel(moderator(0), 'attaching');

    expect(screen.getByRole('link', { name: 'Who can attach' })).toHaveAttribute(
      'aria-current',
      'true'
    );
  });

  it('shows a moderator the way to the archive', () => {
    renderPanel(moderator(0));

    expect(screen.getByRole('link', { name: 'Archive' })).toHaveAttribute(
      'href',
      '/community/archive'
    );
  });

  it('shows a member no way to the archive', () => {
    renderPanel();

    expect(screen.queryByRole('link', { name: 'Archive' })).not.toBeInTheDocument();
  });

  it('shows a member no way to who can attach', () => {
    renderPanel();

    expect(screen.queryByRole('link', { name: 'Who can attach' })).not.toBeInTheDocument();
  });

  it('shows a member no approval queue', () => {
    renderPanel(state({ heldMessages: 0 }));

    expect(screen.queryByRole('link', { name: /Awaiting approval/ })).not.toBeInTheDocument();
  });

  it('leads a member to no page off the board', () => {
    renderPanel();

    expect(screen.queryByRole('link', { name: /User submitted content/ })).not.toBeInTheDocument();
  });

  it('leads a moderator to the removed members', () => {
    renderPanel(moderator(0));

    expect(screen.getByRole('link', { name: 'Removed members' })).toHaveAttribute(
      'href',
      '/community/removed-members'
    );
  });

  it('shows a member no way to the removed members', () => {
    renderPanel();

    expect(screen.queryByRole('link', { name: 'Removed members' })).not.toBeInTheDocument();
  });

  it('leads an admin to the moderators and to the reported members', () => {
    renderPanel(admin());

    expect([
      screen.getByRole('link', { name: 'Moderators' }).getAttribute('href'),
      screen.getByRole('link', { name: 'Reported members' }).getAttribute('href'),
    ]).toEqual(['/admin/community/moderators', '/admin/community/reported-members']);
  });

  it('leads a moderator who is not an admin to neither: those pages are an admin’s', () => {
    renderPanel(moderator(0));

    expect(
      screen.queryByRole('link', { name: /^Moderators$|Reported members/ })
    ).not.toBeInTheDocument();
  });

  it('lists the trending topics first, and the order the reader picks after', async () => {
    renderPanel();

    expect(query.mock.calls.at(-1)?.[0]).toEqual({ sort: 'trending', search: '', pick: null });
    expect(screen.getByRole('button', { name: 'Trending' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Most recent' }));

    expect(query.mock.calls.at(-1)?.[0]).toEqual({ sort: 'recent', search: '', pick: null });
    expect(screen.getByRole('button', { name: 'Most recent' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('narrows the list to what the reader types, once they pause', async () => {
    renderPanel();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search topics' }), ' zines ');

    await waitFor(() =>
      expect(query.mock.calls.at(-1)?.[0]).toEqual({
        sort: 'trending',
        search: 'zines',
        pick: null,
      })
    );
  });

  it('opens the form for a new topic from Create', async () => {
    renderPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByRole('dialog', { name: 'Start a topic' })).toBeInTheDocument();
  });
});
