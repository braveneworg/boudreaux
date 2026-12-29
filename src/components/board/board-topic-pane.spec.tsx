/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import { useInfiniteBoardMessagesQuery } from '@/hooks/queries/use-infinite-board-messages-query';
import type { BoardTopicView } from '@/lib/types/domain/board';
import { createBoardComposerWrapper } from '@/test-utils/board-composer-scene';

import {
  boardMessageFixture,
  boardPictureFixture,
  boardTopicFixture,
  boardViewerFixture,
} from './board-fixtures';
import { BoardTopicPane } from './board-topic-pane';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-infinite-board-messages-query', () => ({
  useInfiniteBoardMessagesQuery: vi.fn(),
}));
// A thread that is shut has read nothing yet.
vi.mock('@/hooks/queries/use-board-replies-query', () => ({
  useBoardRepliesQuery: () => ({ data: undefined, isPending: true }),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

/** The pane over what the topic's read answers. With no `data` it has read nothing yet. */
const renderPane = (state: { data?: BoardTopicView | null; isError?: boolean }) =>
  render(
    <BoardTopicPane
      topicQuery={{
        data: undefined,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
        ...state,
      }}
      viewer={boardViewerFixture()}
      mentionNames={[]}
    />,
    // The messages read from the composer what the reader posted, and their threads write in it.
    { wrapper: createBoardComposerWrapper() }
  );

beforeEach(() => {
  vi.mocked(useInfiniteBoardMessagesQuery).mockReturnValue({
    data: { pages: [{ rows: [boardMessageFixture()], before: null }] },
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  } as never);
});

// The topic shown over its messages is in `board-topic-pane-shown.spec.tsx`.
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

  it('has a description of words alone in the header', () => {
    renderPane({ data: boardTopicFixture({ description: 'Thin, bendy, loud.' }) });

    const header = screen.getByRole('heading', { level: 2 }).parentElement;
    expect(header).toContainElement(screen.getByText('Thin, bendy, loud.'));
  });

  it('has one with a picture under the header', () => {
    const descriptionMessage = boardMessageFixture({
      isDescription: true,
      bodyHtml: '<p>One of a kind.</p>',
      pictures: [boardPictureFixture()],
    });
    renderPane({ data: boardTopicFixture({ description: '', descriptionMessage }) });

    const header = screen.getByRole('heading', { level: 2 }).parentElement;
    expect(screen.getByText('One of a kind.')).toBeInTheDocument();
    expect(header).not.toContainElement(screen.getByText('One of a kind.'));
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
    renderPane({ data: undefined });

    expect(screen.getByRole('status', { name: 'Loading the topic' })).toBeInTheDocument();
  });

  it('says the topic did not load', () => {
    renderPane({ isError: true });

    expect(screen.getByRole('alert')).toHaveTextContent('The topic did not load.');
  });

  it('says a topic that no longer exists is gone, with the way back', () => {
    renderPane({ data: null });

    expect(screen.getByText('This topic is gone')).toBeInTheDocument();
    expect(
      screen.getByText('A moderator deleted it, or removed the member who started it.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to topics' })).toHaveAttribute(
      'href',
      '/community'
    );
  });

  it('says under the messages that changes to the topic are not loading, and that it is trying again', () => {
    renderPane({ data: boardTopicFixture(), isError: true });

    const line = screen.getByRole('status');
    expect(line.textContent).toBe(
      'New changes to the topic are not loading right now. Trying again.'
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Outside the list that scrolls, so it shows wherever the reader is in the topic.
    const scroller = screen.getByRole('list', { name: 'Messages' }).parentElement;
    expect(scroller).not.toContainElement(line);
  });
});
