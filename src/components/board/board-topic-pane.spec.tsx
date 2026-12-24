/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import { boardMessageFixture, boardTopicFixture, boardViewerFixture } from './board-fixtures';
import { BoardTopicPane } from './board-topic-pane';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({}) }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const refetch = vi.fn();

const renderPane = (state: {
  data?: BoardTopicView | null;
  isPending?: boolean;
  isError?: boolean;
}) =>
  render(
    <BoardTopicPane
      topicQuery={{ data: undefined, isPending: false, isError: false, refetch, ...state }}
      viewer={boardViewerFixture()}
      mentionNames={[]}
    />,
    // The messages read from the composer what the reader posted, and their threads write in it.
    { wrapper: createBoardComposerWrapper() }
  );

beforeEach(() => {
  refetch.mockReset();
  vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue({
    data: { pages: [{ rows: [boardMessageFixture()], before: null }] },
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
});

describe('BoardTopicPane', () => {
  it('shows the open topic’s header over its messages', () => {
    renderPane({ data: boardTopicFixture() });

    expect(screen.getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeInTheDocument();
    expect(screen.getByText('Rain damage is just provenance.')).toBeInTheDocument();
  });

  it('scrolls the header with the messages, so a small screen is not all header', () => {
    renderPane({ data: boardTopicFixture() });

    const scroller = screen.getByRole('list', { name: 'Messages' }).parentElement;
    expect(scroller).toContainElement(screen.getByRole('heading', { level: 2 }));
  });

  it('keeps the topic’s name in a bar that stays, for when its header has scrolled away', () => {
    renderPane({ data: boardTopicFixture() });

    // The bar is what holds the way back.
    const bar = screen.getByRole('link', { name: 'Back to topics' }).parentElement;
    if (bar === null) throw new Error('The way back has no bar around it');

    // The heading already names the topic to a screen reader.
    expect(within(bar).getByText('Flexi discs')).toHaveAttribute('aria-hidden', 'true');
  });

  it('links back to the topic list, for a screen that shows one column', () => {
    renderPane({ data: boardTopicFixture() });

    expect(screen.getByRole('link', { name: 'Back to topics' })).toHaveAttribute(
      'href',
      '/community'
    );
  });

  it('says the topic is loading', () => {
    renderPane({ isPending: true });

    expect(screen.getByRole('status', { name: 'Loading the topic' })).toBeInTheDocument();
  });

  it('says the topic did not load, and asks again on request', async () => {
    renderPane({ isError: true });

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent('The topic did not load.');
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('says a topic that no longer exists is gone, with the way back', () => {
    renderPane({ data: null });

    expect(screen.getByText('This topic is gone')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to topics' })).toHaveAttribute(
      'href',
      '/community'
    );
  });

  it('keeps showing the topic when a refresh of it fails', () => {
    renderPane({ data: boardTopicFixture(), isError: true });

    expect(screen.getByRole('heading', { level: 2, name: 'Flexi discs' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
