// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import type { BoardTopicPage } from '@/lib/types/domain/board';

import { useInfiniteBoardTopicsQuery } from './use-infinite-board-topics-query';

const useInfiniteQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: (options: unknown) => useInfiniteQueryMock(options),
}));

interface TopicsQueryOptions {
  queryKey: unknown[];
  refetchInterval?: number | false;
  initialPageParam: number;
  queryFn: (ctx: { pageParam: number; signal?: AbortSignal }) => Promise<BoardTopicPage>;
  getNextPageParam: (lastPage: { nextSkip: number | null }) => number | null;
}

const page: BoardTopicPage = {
  rows: [
    {
      id: 'c'.repeat(24),
      title: 'Flexi discs',
      category: 'RECORDS',
      tags: ['flexi'],
      accent: 'orchid',
      creator: { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) },
      replyCount: 3,
      createdAt: '2026-12-17T10:00:00.000Z',
    },
  ],
  nextSkip: 20,
};

const getOptions = (
  list: Parameters<typeof useInfiniteBoardTopicsQuery>[0] = { sort: 'trending', search: '' },
  overrides: InfiniteQueryOptionsOverride<BoardTopicPage> = {}
): TopicsQueryOptions => {
  useInfiniteQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useInfiniteBoardTopicsQuery(list, overrides));
  return useInfiniteQueryMock.mock.calls.at(-1)?.[0] as TopicsQueryOptions;
};

const stubFetch = (body: unknown, status = 200): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

beforeEach(() => {
  useInfiniteQueryMock.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

describe('useInfiniteBoardTopicsQuery', () => {
  it('keys the list by its order and its search, so each is cached apart', () => {
    expect(getOptions({ sort: 'oldest', search: ' Zines ' }).queryKey).toEqual([
      'board',
      'topics',
      'oldest',
      'zines',
    ]);
  });

  it('keys and asks for the topics with a tag apart from every topic', async () => {
    const fetchMock = stubFetch(page);
    const options = getOptions({
      sort: 'trending',
      search: '',
      pick: { kind: 'tag', value: 'flexi' },
    });

    await options.queryFn({ pageParam: 0 });

    expect(options.queryKey).toEqual(['board', 'topics', 'trending', '', 'tag', 'flexi']);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/board/topics?sort=trending&skip=0&take=20&tag=flexi'
    );
  });

  it('reads a topic sent without tags as one with none', async () => {
    const { tags: _, ...row } = page.rows[0];
    stubFetch({ rows: [row], nextSkip: null });

    await expect(getOptions().queryFn({ pageParam: 0 })).resolves.toEqual({
      rows: [{ ...row, tags: [] }],
      nextSkip: null,
    });
  });

  it('starts at the first page and follows each page’s offset', () => {
    const options = getOptions();

    expect(options.initialPageParam).toBe(0);
    expect(options.getNextPageParam({ nextSkip: 40 })).toBe(40);
    expect(options.getNextPageParam({ nextSkip: null })).toBeNull();
  });

  it('reads a page in the list’s order, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(page);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ pageParam: 20, signal })).resolves.toEqual(page);
    expect(fetchMock.mock.calls).toEqual([
      ['/api/board/topics?sort=trending&skip=20&take=20', { signal }],
    ]);
  });

  it('sends the search only when there is one', async () => {
    const fetchMock = stubFetch(page);

    await getOptions({ sort: 'recent', search: ' flexi discs ' }).queryFn({ pageParam: 0 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/board/topics?sort=recent&skip=0&take=20&search=flexi+discs'
    );
  });

  it('asks again every thirty seconds, and lets the caller stop it', () => {
    expect(getOptions().refetchInterval).toBe(30_000);
    expect(
      getOptions({ sort: 'trending', search: '' }, { refetchInterval: false }).refetchInterval
    ).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Internal server error' }, 500);

    await expect(getOptions().queryFn({ pageParam: 0 })).rejects.toThrow('Failed to load topics');
  });

  it('throws on a body that is not a page of topics', async () => {
    stubFetch({ rows: [{ id: 'x' }], nextSkip: null });

    await expect(getOptions().queryFn({ pageParam: 0 })).rejects.toThrow(/Invalid response/);
  });
});
