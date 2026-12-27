/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ReactElement } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useInfiniteBoardTopicsQuery } from '@/hooks/queries/use-infinite-board-topics-query';
import { createQueryWrapper } from '@/test-utils/create-query-wrapper';

import { BoardComposerProvider } from './board-composer';
import { TOPIC_ID, boardViewerStateFixture } from './board-fixtures';
import { BoardTopicsPanel } from './board-topics-panel';

const searchParams = vi.hoisted(() => ({ current: new URLSearchParams() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => searchParams.current,
}));
vi.mock('@/hooks/queries/use-infinite-board-topics-query', () => ({
  useInfiniteBoardTopicsQuery: vi.fn(),
}));
vi.mock('./use-board-now', () => ({ useBoardNow: () => null }));

const query = vi.mocked(useInfiniteBoardTopicsQuery);

const panel = (): ReactElement => (
  <BoardComposerProvider viewerState={boardViewerStateFixture()}>
    <BoardTopicsPanel
      viewerState={boardViewerStateFixture()}
      topicId={TOPIC_ID}
      openTopicId={TOPIC_ID}
      view={null}
      shownInOneColumn
    />
  </BoardComposerProvider>
);
const pickTo = (rerender: (ui: ReactElement) => void, address: string): void => {
  searchParams.current = new URLSearchParams(address);
  rerender(panel());
};

beforeEach(() => {
  searchParams.current = new URLSearchParams();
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

describe('BoardTopicsPanel with a tag or a category picked', () => {
  it('lists the topics with the tag the address names, in the order the tag gives', () => {
    searchParams.current = new URLSearchParams('tag=flexi');

    render(panel(), { wrapper: createQueryWrapper() });

    expect(query.mock.calls.at(-1)?.[0]).toEqual({
      sort: 'trending',
      search: '',
      pick: { kind: 'tag', value: 'flexi' },
    });
    expect(
      screen.getByRole('link', { name: '#flexi, show every topic again' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Sort topics' })).not.toBeInTheDocument();
  });

  it('drops the search typed before, which would leave out topics that share it', async () => {
    const { rerender } = render(panel(), { wrapper: createQueryWrapper() });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search topics' }), 'polka');
    await waitFor(() => expect(query.mock.calls.at(-1)?.[0].search).toBe('polka'));

    pickTo(rerender, 'tag=flexi');

    expect(screen.getByRole('searchbox', { name: 'Search topics' })).toHaveValue('');
    expect(query.mock.calls.at(-1)?.[0]).toEqual({
      sort: 'trending',
      search: '',
      pick: { kind: 'tag', value: 'flexi' },
    });
  });

  it('keeps the order the reader chose for when every topic is back', async () => {
    const { rerender } = render(panel(), { wrapper: createQueryWrapper() });
    await userEvent.click(screen.getByRole('button', { name: 'Oldest' }));

    pickTo(rerender, 'tag=flexi');
    pickTo(rerender, '');

    expect(screen.getByRole('button', { name: 'Oldest' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('moves the focus to what says so, as what was pressed may be gone', () => {
    const { rerender } = render(panel(), { wrapper: createQueryWrapper() });
    expect(document.body).toHaveFocus();

    pickTo(rerender, 'tag=flexi');
    expect(screen.getByRole('group', { name: 'Showing only #flexi' })).toHaveFocus();

    pickTo(rerender, '');
    expect(screen.getByRole('group', { name: 'Showing every topic' })).toHaveFocus();
  });
});
