/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { render, screen, within } from '@testing-library/react';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import type { BoardTopicPick } from '@/lib/board/board-pick';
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
  category: 'VINYL',
  accent: 'cyan',
  creator: { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) },
  replyCount: 3,
  tags: [],
  createdAt: '2026-12-17T15:33:00.000Z',
  ...overrides,
});

const query = vi.mocked(useInfiniteBoardTopicsQuery);

/** What the read answers. With no `data` it has read nothing yet. */
const answer = (state: object): void => {
  query.mockReturnValue({
    data: undefined,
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

const renderList = (
  search = '',
  openTopicId: string | null = null,
  pick: BoardTopicPick | null = null
) =>
  render(<BoardTopicList sort="trending" search={search} pick={pick} openTopicId={openTopicId} />);

describe('BoardTopicList', () => {
  it('asks for the list in the order, the search and the pick it is given', () => {
    const pick = { kind: 'tag', value: 'flexi' } as const;
    answer(pages());

    render(<BoardTopicList sort="oldest" search="zines" pick={pick} openTopicId={null} />);

    expect(query.mock.calls.at(-1)?.[0]).toEqual({ sort: 'oldest', search: 'zines', pick });
  });

  it('leads from a topic’s category and tags to the topics that share them, beside its own link', () => {
    answer(pages(topic({ tags: ['flexi', '7-inch'] })));

    renderList();

    expect(
      screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])
    ).toEqual([
      ['Flexi discs', `/community?topic=${FIRST}`],
      ['Vinyl', '/community?category=vinyl'],
      ['#flexi', '/community?tag=flexi'],
      ['#7-inch', '/community?tag=7-inch'],
    ]);
  });

  it('lists each topic as a link to it, with who started it, its replies and its age', () => {
    answer(
      pages(
        topic(),
        topic({ id: SECOND, title: 'Zine swap', category: 'ZINES_AND_PRINT', replyCount: 1 })
      )
    );

    renderList();

    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByRole('link', { name: 'Flexi discs' })).toHaveAttribute(
      'href',
      `/community?topic=${FIRST}`
    );
    expect(first).toHaveTextContent('Flexi discs');
    expect(first).toHaveTextContent('Vinyl');
    expect(first).toHaveTextContent('@ann');
    expect(first).toHaveTextContent('3 replies');
    expect(first).toHaveTextContent('12 min ago');
    expect(second).toHaveTextContent('1 reply');
  });

  // Where the count is drawn is the browser's: `community-board-topic-strip.spec.ts`.
  it.each([
    ['after its topic tags', ['flexi', '7-inch']],
    ['after its age, when it has no topic tag', []],
  ])('ends a topic with its reply count, %s', (_name, tags) => {
    answer(pages(topic({ tags })));

    renderList();

    expect(screen.getByRole('listitem').textContent).toMatch(/3 replies$/);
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
    answer({ data: undefined });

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

  it.each([
    ['', 'No topics tagged #flexi'],
    ['polka', 'No topics tagged #flexi match “polka”'],
  ])('says no topic has the tag picked, with the search “%s”', (search, title) => {
    answer(pages());

    renderList(search, null, { kind: 'tag', value: 'flexi' });

    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('says no topic is in the category picked', () => {
    answer(pages());

    renderList('', null, { kind: 'category', value: 'VINYL' });

    expect(screen.getByText('No topics in Vinyl')).toBeInTheDocument();
  });

  it('says the list did not load', () => {
    answer({ isError: true });

    renderList();

    expect(screen.getByRole('alert')).toHaveTextContent('Topics did not load.');
  });

  it('says under the list that new topics are not loading, and that it is trying again', () => {
    answer({ ...pages(topic()), isError: true });

    renderList();

    const line = screen.getByRole('status');
    expect(line.textContent).toBe('New topics are not loading right now. Trying again.');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Outside the list that scrolls, so it shows wherever the reader is in it.
    const scroller = screen.getByRole('list').parentElement;
    expect(scroller).not.toContainElement(line);
  });

  it('scrolls on its own, so the panel around it stays put', () => {
    answer(pages(topic()));

    renderList();

    const scroller = screen.getByRole('list').closest('[data-board-scroller]');
    expect(scroller?.parentElement).toHaveClass('min-h-0', 'flex-1');
  });

  it('says more topics are loading while the next page is fetched', () => {
    answer({ ...pages(topic()), hasNextPage: true, isFetchingNextPage: true });

    renderList();

    expect(screen.getByRole('status', { name: 'Loading more topics' })).toBeInTheDocument();
  });
});
