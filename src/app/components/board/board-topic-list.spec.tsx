/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import type { BoardTopicRow } from '@/lib/types/domain/board';

import { BoardTopicList } from './board-topic-list';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({
  useBoardNow: () => Date.parse('2026-12-17T15:45:00.000Z'),
}));

const FIRST = 'c'.repeat(24);
const SECOND = 'd'.repeat(24);

const topic = (overrides: Partial<BoardTopicRow> = {}): BoardTopicRow => ({
  id: FIRST,
  title: 'Flexi discs',
  category: 'RECORDS',
  accent: 'cyan',
  creator: { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) },
  replyCount: 3,
  createdAt: '2026-12-17T15:33:00.000Z',
  ...overrides,
});

const query = vi.mocked(useInfiniteBoardTopicsQuery);

const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
    ...state,
  } as never);
};

const pages = (...rows: BoardTopicRow[]): object => ({
  data: { pages: [{ rows, nextSkip: null }] },
});

const renderList = (search = '', openTopicId: string | null = null) =>
  render(<BoardTopicList sort="trending" search={search} openTopicId={openTopicId} />);

describe('BoardTopicList', () => {
  it('asks for the list in the order and the search it is given', () => {
    answer(pages());

    render(<BoardTopicList sort="oldest" search="zines" openTopicId={null} />);

    expect(query.mock.calls.at(-1)?.[0]).toEqual({ sort: 'oldest', search: 'zines' });
  });

  it('lists each topic as a link to it, with who started it, its replies and its age', () => {
    answer(
      pages(topic(), topic({ id: SECOND, title: 'Zine swap', category: 'ZINES', replyCount: 1 }))
    );

    renderList();

    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByRole('link')).toHaveAttribute('href', `/community?topic=${FIRST}`);
    expect(first).toHaveTextContent('Flexi discs');
    expect(first).toHaveTextContent('Records');
    expect(first).toHaveTextContent('@ann');
    expect(first).toHaveTextContent('3 replies');
    expect(first).toHaveTextContent('12 min ago');
    expect(second).toHaveTextContent('1 reply');
  });

  it('marks the open topic', () => {
    answer(pages(topic(), topic({ id: SECOND, title: 'Zine swap' })));

    renderList('', SECOND);

    expect(screen.getByRole('link', { name: /Zine swap/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: /Flexi discs/ })).not.toHaveAttribute('aria-current');
  });

  it('names no one for a topic whose creator was removed', () => {
    answer(pages(topic({ creator: null })));

    renderList();

    expect(screen.getByRole('listitem')).not.toHaveTextContent('@');
  });

  it('says the list is loading', () => {
    answer({ isPending: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading topics' })).toBeInTheDocument();
  });

  it('says there are no topics yet, and how to start one', () => {
    answer(pages());

    renderList();

    expect(screen.getByText('No topics yet')).toBeInTheDocument();
    expect(screen.getByText('Start the first one with Create.')).toBeInTheDocument();
  });

  it('says a search found nothing, naming the search', () => {
    answer(pages());

    renderList('polka');

    expect(screen.getByText('No topics match “polka”')).toBeInTheDocument();
  });

  it('says the list did not load, and asks again on request', async () => {
    const refetch = vi.fn();
    answer({ isError: true, refetch });

    renderList();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Topics did not load.');
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the topics it has when a refresh fails', () => {
    answer({ ...pages(topic()), isError: true });

    renderList();

    expect(screen.getByRole('link', { name: /Flexi discs/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says more topics are loading while the next page is fetched', () => {
    answer({ ...pages(topic()), hasNextPage: true, isFetchingNextPage: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading more topics' })).toBeInTheDocument();
  });
});
