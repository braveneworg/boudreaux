// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import { REPORTED_USERS_PAGE_SIZE } from '@/lib/validation/abuse-report-schema';

import { useInfiniteReportedUsersQuery } from './use-infinite-reported-users-query';

const useInfiniteQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  keepPreviousData: Symbol('keepPreviousData'),
  useInfiniteQuery: (options: unknown) => useInfiniteQueryMock(options),
}));

interface InfiniteOptions {
  queryKey: unknown[];
  initialPageParam: number;
  enabled?: boolean;
  queryFn: (ctx: { pageParam: number; signal?: AbortSignal }) => Promise<unknown>;
  getNextPageParam: (lastPage: { nextSkip: number | null }) => number | null;
}

const optionsFor = (search?: string, override?: { enabled: boolean }): InfiniteOptions => {
  useInfiniteQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useInfiniteReportedUsersQuery(search, override));

  return useInfiniteQueryMock.mock.calls.at(-1)?.[0] as InfiniteOptions;
};

const stubFetch = (response: unknown): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
};

const EMPTY_PAGE = { ok: true, json: async () => ({ rows: [], nextSkip: null }) };

beforeEach(() => useInfiniteQueryMock.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('useInfiniteReportedUsersQuery', () => {
  it('keys the query by the search', () => {
    expect(optionsFor('Spam').queryKey).toEqual(['abuseReports', 'reportedUsers', 'spam']);
  });

  it('starts at the first row', () => {
    expect(optionsFor().initialPageParam).toBe(0);
  });

  it('takes the next page from where the last one says it starts', () => {
    expect(optionsFor().getNextPageParam({ nextSkip: 24 })).toBe(24);
  });

  it('stops when the last page names no next one', () => {
    expect(optionsFor().getNextPageParam({ nextSkip: null })).toBeNull();
  });

  it('asks the route for one page, uncached, and hands on the signal', async () => {
    const fetchMock = stubFetch(EMPTY_PAGE);
    const { signal } = new AbortController();

    await optionsFor().queryFn({ pageParam: 24, signal });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/reported-users?skip=24&take=${REPORTED_USERS_PAGE_SIZE}`,
      { cache: 'no-store', signal }
    );
  });

  it('adds the search to the request', async () => {
    const fetchMock = stubFetch(EMPTY_PAGE);

    await optionsFor('abc').queryFn({ pageParam: 0 });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/reported-users?skip=0&take=${REPORTED_USERS_PAGE_SIZE}&search=abc`,
      { cache: 'no-store', signal: undefined }
    );
  });

  it('fails when the route refuses', async () => {
    stubFetch({ ok: false });

    await expect(optionsFor().queryFn({ pageParam: 0 })).rejects.toThrow(
      'The reported members could not be loaded.'
    );
  });

  it('fails on a page that is not the shape the route answers', async () => {
    stubFetch({ ok: true, json: async () => ({ rows: [{ userId: 'u1' }], nextSkip: null }) });

    await expect(optionsFor().queryFn({ pageParam: 0 })).rejects.toThrow();
  });

  it('lets the caller override what is not the key or the fetch', () => {
    expect(optionsFor('', { enabled: false }).enabled).toBe(false);
  });
});
