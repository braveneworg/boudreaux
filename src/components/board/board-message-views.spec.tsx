/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import { useBoardHeldQuery } from '@/hooks/queries/use-board-held-query';
import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import type { BoardMessageInTopicView } from '@/lib/types/domain/board';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import {
  TOPIC_ID,
  boardMessageFixture,
  boardViewerFixture,
  boardViewerStateFixture,
} from './board-fixtures';
import { BoardHeldQueue } from './board-held-queue';
import { BoardSearchResults } from './board-search-results';

// The board runs its actions with `useBoardAction`, which holds the router for the entries that read the page again.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries/use-board-held-query', () => ({ useBoardHeldQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-board-message-search-query', () => ({
  useBoardMessageSearchQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const OTHER_TOPIC = '9'.repeat(24);
const held = vi.mocked(useBoardHeldQuery);
const search = vi.mocked(useBoardMessageSearchQuery);

const row = (
  index: number,
  overrides: Partial<BoardMessageInTopicView> = {}
): BoardMessageInTopicView => ({
  ...boardMessageFixture({
    id: index.toString(16).padStart(24, '0'),
    topicId: OTHER_TOPIC,
    bodyHtml: `<p>Message ${index}</p>`,
  }),
  topicTitle: 'Zine swap',
  ...overrides,
});

/** What a search answers: these rows, of this many in all. */
const found = (rows: BoardMessageInTopicView[], total = rows.length): object => ({
  total,
  rows: rows.map((message) => ({ ...message, bodyText: '' })),
});

/** What a read answers. With no `data` it has read nothing yet. */
const state = (overrides: object): never =>
  ({ data: undefined, isError: false, refetch: vi.fn(), ...overrides }) as never;

/** The part of a view that scrolls, found from something inside it. */
const scrollerOf = (inside: HTMLElement): Element | null => inside.closest('.overflow-y-auto');

const moderator = boardViewerStateFixture({
  viewer: boardViewerFixture({ isModerator: true }),
  heldMessages: 1,
});

beforeEach(() => {
  held.mockReset();
  search.mockReset();
  held.mockReturnValue(state({ data: [] }));
  search.mockReturnValue(state({ data: found([]) }));
});

describe('BoardHeldQueue', () => {
  const renderQueue = (viewerState = moderator) =>
    render(<BoardHeldQueue viewerState={viewerState} topicId={TOPIC_ID} />, {
      wrapper: createQueryWrapper(),
    });

  it('lists each held message with the topic it waits in and the decision on it', () => {
    held.mockReturnValue(state({ data: [row(1, { status: 'HELD', hasLink: true })] }));

    renderQueue();

    const item = screen.getByRole('listitem');
    expect(within(item).getByRole('link', { name: 'Zine swap' })).toHaveAttribute(
      'href',
      `/community?topic=${OTHER_TOPIC}`
    );
    expect(within(item).getByText('Message 1')).toBeInTheDocument();
    expect(within(item).getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(within(item).getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('says nothing is waiting', () => {
    renderQueue();

    expect(screen.getByText('Nothing is awaiting approval')).toBeInTheDocument();
  });

  it('shows a member nothing, and reads nothing for them', () => {
    renderQueue(boardViewerStateFixture());

    expect(
      screen.getByText('Only moderators can see the messages awaiting approval.')
    ).toBeInTheDocument();
    expect(held.mock.calls.at(-1)?.[0]).toMatchObject({ enabled: false });
  });

  it('says the queue is loading', () => {
    held.mockReturnValue(state({ data: undefined }));

    renderQueue();

    expect(screen.getByRole('status', { name: 'Loading held messages' })).toBeInTheDocument();
  });

  it('says the queue is loading while who is looking is not known yet', () => {
    render(<BoardHeldQueue viewerState={undefined} topicId={TOPIC_ID} />, {
      wrapper: createQueryWrapper(),
    });

    expect(screen.getByRole('status', { name: 'Loading held messages' })).toBeInTheDocument();
    expect(
      screen.queryByText('Only moderators can see the messages awaiting approval.')
    ).not.toBeInTheDocument();
  });

  it('says the queue did not load', () => {
    held.mockReturnValue(state({ isError: true }));

    renderQueue();

    expect(screen.getByRole('alert')).toHaveTextContent('Held messages did not load.');
  });

  it('says at the pane’s foot that new held messages are not loading, and that it is trying again', () => {
    // A queue read with nothing in it, and then a read that failed.
    held.mockReturnValue(state({ data: [], isError: true }));

    renderQueue();

    const line = screen.getByRole('status');
    expect(line.textContent).toBe('New held messages are not loading right now. Trying again.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Outside the part that scrolls, so it shows wherever the reader is in the queue.
    expect(scrollerOf(screen.getByText('Nothing is awaiting approval'))).not.toContainElement(line);
  });
});

describe('BoardSearchResults', () => {
  const renderResults = (q = 'flexi') =>
    render(<BoardSearchResults q={q} viewer={boardViewerFixture()} topicId={TOPIC_ID} />, {
      wrapper: createQueryWrapper(),
    });

  it('searches for what the address asks, and says so in its heading', () => {
    renderResults();

    expect(search.mock.calls.at(-1)?.[0]).toBe('flexi');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Messages matching “flexi”' })
    ).toBeInTheDocument();
  });

  it('heads a search for a member’s messages by their name', () => {
    renderResults('@ann');

    expect(screen.getByRole('heading', { level: 2, name: 'Messages by @ann' })).toBeInTheDocument();
  });

  it('lists each match with a link to the topic it is in', () => {
    search.mockReturnValue(state({ data: found([row(1), row(2)]) }));

    renderResults();

    const [first] = screen.getAllByRole('listitem');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(within(first).getByRole('link', { name: 'Zine swap' })).toHaveAttribute(
      'href',
      `/community?topic=${OTHER_TOPIC}`
    );
    expect(within(first).getByText('Message 1')).toBeInTheDocument();
  });

  it('says how many match when it shows only the first of them', () => {
    const rows = Array.from({ length: 30 }, (_, index) => row(index));
    search.mockReturnValue(state({ data: found(rows, 412) }));

    renderResults();

    expect(screen.getByText('Showing the first 30 of 412 matches.')).toBeInTheDocument();
  });

  it('says nothing of a count when it shows every match', () => {
    const rows = Array.from({ length: 30 }, (_, index) => row(index));
    search.mockReturnValue(state({ data: found(rows) }));

    renderResults();

    expect(screen.queryByText(/Showing the first/)).not.toBeInTheDocument();
  });

  it('says nothing matched, naming the search', () => {
    renderResults('polka');

    expect(screen.getByText('No messages match “polka”')).toBeInTheDocument();
  });

  it('says the search is running', () => {
    search.mockReturnValue(state({ data: undefined }));

    renderResults();

    expect(screen.getByRole('status', { name: 'Searching messages' })).toBeInTheDocument();
  });

  it('says the search did not run', () => {
    search.mockReturnValue(state({ isError: true }));

    renderResults();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The search did not run. Wait a moment and try again.'
    );
  });

  it('keeps the matches it read when a later read fails, and offers another try at the pane’s foot', () => {
    search.mockReturnValue(state({ data: found([row(1)]), isError: true }));

    renderResults();

    const line = screen.getByRole('status');
    // Nothing searches again by itself, so the line promises no other try.
    expect(line.textContent).toBe('New matches are not loading right now.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Outside the part that scrolls, so it shows wherever the reader is in the matches.
    expect(scrollerOf(screen.getByRole('listitem'))).not.toContainElement(line);
  });

  it('asks for something to look for when the address names no search', () => {
    renderResults('');

    expect(screen.getByText('Type what to look for in the search above.')).toBeInTheDocument();
  });
});
