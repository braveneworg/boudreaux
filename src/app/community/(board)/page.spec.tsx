/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';

import { seedBoardPage } from '@/lib/board/board-page-data';
import { boardCaller } from '@/lib/board/board-route';
import { queryKeys } from '@/lib/query-keys';

import BoardPage, { metadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/lib/board/board-route', () => ({ boardCaller: vi.fn() }));
vi.mock('@/lib/board/board-page-data', () => ({ seedBoardPage: vi.fn() }));
vi.mock('@/lib/utils/get-query-client', () => ({ getQueryClient: () => new QueryClient() }));

// The board, standing in for itself: it shows what it was handed, and what
// it finds already read when it mounts.
vi.mock('@/app/components/board/board', () => ({
  Board: ({ defaultTopicId, className }: { defaultTopicId: string | null; className?: string }) => {
    const seeded = useQueryClient().getQueryData<{ viewer: null }>(queryKeys.board.viewer());

    return (
      <div
        data-testid="board"
        data-default-topic={defaultTopicId ?? 'none'}
        data-seeded={seeded === undefined ? 'no' : 'yes'}
        className={className}
      />
    );
  },
}));

const FIRST = 'a'.repeat(24);
const NAMED = 'b'.repeat(24);
const USER = { id: 'c'.repeat(24), username: 'ann', role: 'user' };

const open = async (query: Record<string, string | string[] | undefined> = {}) => {
  const page = await BoardPage({ searchParams: Promise.resolve(query) });

  return render(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>);
};

describe('the message board’s page', () => {
  beforeEach(() => {
    vi.mocked(boardCaller).mockResolvedValue({ banned: false, user: null });
    vi.mocked(seedBoardPage).mockImplementation(async (queryClient) => {
      queryClient.setQueryData(queryKeys.board.viewer(), { viewer: null });

      return FIRST;
    });
  });

  it('is titled for the menu entry that leads to it', () => {
    expect(metadata.title).toBe('Community');
  });

  it('shows the board, opening on the first topic the server read', async () => {
    await open();

    expect(screen.getByTestId('board')).toHaveAttribute('data-default-topic', FIRST);
  });

  it('hands the board what the server read, so it arrives with its first screen', async () => {
    await open();

    expect(screen.getByTestId('board')).toHaveAttribute('data-seeded', 'yes');
  });

  it('shows a board with no topics yet', async () => {
    vi.mocked(seedBoardPage).mockResolvedValue(null);

    await open();

    expect(screen.getByTestId('board')).toHaveAttribute('data-default-topic', 'none');
  });

  it('reads for a guest at the plain address', async () => {
    await open();

    expect(vi.mocked(seedBoardPage).mock.calls.at(0)?.slice(1)).toEqual([
      null,
      { topicId: null, view: null, q: '' },
    ]);
  });

  it('reads for the signed-in reader, where the address says they are', async () => {
    vi.mocked(boardCaller).mockResolvedValue({ banned: false, user: USER });

    await open({ topic: NAMED, view: 'search', q: ' tour ' });

    expect(vi.mocked(seedBoardPage).mock.calls.at(0)?.slice(1)).toEqual([
      USER,
      { topicId: NAMED, view: 'search', q: 'tour' },
    ]);
  });

  it('takes the first of a parameter given twice, and nothing it does not know', async () => {
    await open({ topic: [NAMED, FIRST], view: 'everything', page: '2' });

    expect(vi.mocked(seedBoardPage).mock.calls.at(0)?.at(2)).toEqual({
      topicId: NAMED,
      view: null,
      q: '',
    });
  });

  it('is not found to a suspended account, which reads nothing', async () => {
    vi.mocked(boardCaller).mockResolvedValue({ banned: true });

    await expect(open()).rejects.toThrow('NOT_FOUND');
    expect(seedBoardPage).not.toHaveBeenCalled();
  });

  it('fills the window under the site header, at each of the header’s heights', async () => {
    await open();

    expect(screen.getByTestId('board')).toHaveClass(
      'h-[calc(100dvh-3.625rem)]',
      'md:h-[calc(100dvh-7.625rem)]',
      'xl:h-[calc(100dvh-8rem)]'
    );
  });
});
