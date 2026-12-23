/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useBoardHeldQuery } from '@/hooks/queries/use-board-held-query';
import { useBoardMessageSearchQuery } from '@/hooks/queries/use-board-message-search-query';
import type { BoardMessageInTopicView } from '@/lib/types/domain/board';

import {
  TOPIC_ID,
  boardMessageFixture,
  boardViewerFixture,
  boardViewerStateFixture,
} from './board-fixtures';
import { BoardHeldQueue } from './board-held-queue';
import { BoardSearchResults } from './board-search-results';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/queries/use-board-held-query', () => ({ useBoardHeldQuery: vi.fn() }));
vi.mock('@/hooks/queries/use-board-message-search-query', () => ({
  useBoardMessageSearchQuery: vi.fn(),
}));
vi.mock('./use-board-actions', () => ({ useBoardActions: () => ({}) }));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const OTHER_TOPIC = '9'.repeat(24);
const held = vi.mocked(useBoardHeldQuery);
const search = vi.mocked(useBoardMessageSearchQuery);
const refetch = vi.fn();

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

const state = (overrides: object): never =>
  ({ data: undefined, isPending: false, isError: false, refetch, ...overrides }) as never;

const moderator = boardViewerStateFixture({
  viewer: boardViewerFixture({ isModerator: true }),
  heldMessages: 1,
});

beforeEach(() => {
  held.mockReset();
  search.mockReset();
  refetch.mockReset();
  held.mockReturnValue(state({ data: [] }));
  search.mockReturnValue(state({ data: found([]) }));
});

describe('BoardHeldQueue', () => {
  const renderQueue = (viewerState = moderator) =>
    render(<BoardHeldQueue viewerState={viewerState} topicId={TOPIC_ID} />);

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
    held.mockReturnValue(state({ isPending: true }));

    renderQueue();

    expect(screen.getByRole('status', { name: 'Loading held messages' })).toBeInTheDocument();
  });

  it('says the queue did not load, and asks again on request', async () => {
    held.mockReturnValue(state({ isError: true }));

    renderQueue();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Held messages did not load.');
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});

describe('BoardSearchResults', () => {
  const renderResults = (q = 'flexi') =>
    render(<BoardSearchResults q={q} viewer={boardViewerFixture()} topicId={TOPIC_ID} />);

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
    search.mockReturnValue(state({ isPending: true }));

    renderResults();

    expect(screen.getByRole('status', { name: 'Searching messages' })).toBeInTheDocument();
  });

  it('says the search did not run, and asks again on request', async () => {
    search.mockReturnValue(state({ isError: true }));

    renderResults();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The search did not run. Wait a moment and try again.'
    );
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('asks for something to look for when the address names no search', () => {
    renderResults('');

    expect(screen.getByText('Type what to look for in the search above.')).toBeInTheDocument();
  });
});
