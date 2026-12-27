/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { BoardArchivePage } from '@/lib/types/domain/board-archive';

import { useBoardArchivedPicksQuery } from './use-board-archived-picks-query';
import { useInfiniteBoardArchiveQuery } from './use-infinite-board-archive-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
  useInfiniteQuery: (options: unknown) => useQueryMock(options),
}));

interface ReadOptions {
  queryKey: unknown[];
  queryFn: (ctx: { pageParam: number }) => Promise<unknown>;
  getNextPageParam: (page: { nextSkip: number | null }) => number | null;
}

const author = { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) };
const stamp = { archivedAt: '2026-12-20T10:00:00.000Z', archivedBy: 'mo' };
const page: BoardArchivePage = {
  rows: [
    { kind: 'topic', id: 'b'.repeat(24), title: 'Flexi discs', author, ...stamp },
    {
      kind: 'message',
      id: 'c'.repeat(24),
      topicTitle: 'Lathe cuts',
      bodyText: 'hi',
      isReply: false,
      archivedWithin: 'topic',
      author,
      ...stamp,
      archivedBy: null,
    },
  ],
  nextSkip: 20,
};
const picks = [
  { pick: { kind: 'tag', value: 'flexi' }, ...stamp },
  { pick: { kind: 'category', value: 'TRADES' }, ...stamp },
];

const optionsOf = (useRead: () => unknown): ReadOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(useRead);

  return useQueryMock.mock.calls.at(-1)?.[0] as ReadOptions;
};

const stubFetch = (body: unknown, status = 200): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  });
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('useInfiniteBoardArchiveQuery', () => {
  it('caches each search apart, whatever its case and spaces', () => {
    expect(optionsOf(() => useInfiniteBoardArchiveQuery(' Flexi ')).queryKey).toEqual([
      'board',
      'archive',
      'flexi',
    ]);
  });

  it('asks for a page of what is searched for, and takes both kinds of row', async () => {
    const fetchMock = stubFetch(page);

    const read = optionsOf(() => useInfiniteBoardArchiveQuery(' flexi ')).queryFn({
      pageParam: 20,
    });

    await expect(read).resolves.toEqual(page);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/board/archive?skip=20&take=20&search=flexi');
  });

  it('asks for everything when the search is empty', async () => {
    const fetchMock = stubFetch(page);

    await optionsOf(() => useInfiniteBoardArchiveQuery('  ')).queryFn({ pageParam: 0 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/board/archive?skip=0&take=20');
  });

  it('goes on from where the last page ended, and stops where it says so', () => {
    const { getNextPageParam } = optionsOf(() => useInfiniteBoardArchiveQuery(''));

    expect([getNextPageParam({ nextSkip: 20 }), getNextPageParam({ nextSkip: null })]).toEqual([
      20,
      null,
    ]);
  });

  it('fails when the page is not one it knows', async () => {
    stubFetch({ rows: [{ kind: 'vote' }], nextSkip: null });

    await expect(
      optionsOf(() => useInfiniteBoardArchiveQuery('')).queryFn({ pageParam: 0 })
    ).rejects.toThrow();
  });
});

describe('useBoardArchivedPicksQuery', () => {
  it('reads the archived tags and categories', async () => {
    const fetchMock = stubFetch(picks);
    const { queryKey, queryFn } = optionsOf(() => useBoardArchivedPicksQuery());

    await expect(queryFn({ pageParam: 0 })).resolves.toEqual(picks);
    expect([queryKey, fetchMock.mock.calls[0]?.[0]]).toEqual([
      ['board', 'archivedPicks'],
      '/api/board/archive/picks',
    ]);
  });

  it('fails when the answer is not OK', async () => {
    stubFetch({ error: 'Forbidden' }, 403);

    await expect(
      optionsOf(() => useBoardArchivedPicksQuery()).queryFn({ pageParam: 0 })
    ).rejects.toThrow('Failed to load archived tags and categories');
  });
});
