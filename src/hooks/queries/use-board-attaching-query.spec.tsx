// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardAttachingRow } from '@/lib/types/domain/board';

import { useBoardAttachingQuery } from './use-board-attaching-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface AttachingQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardAttachingRow[]>;
}

const row: BoardAttachingRow = { userId: 'b'.repeat(24), username: 'fan', exempt: true };

const getOptions = (
  overrides: QueryOptionsOverride<BoardAttachingRow[]> = {}
): AttachingQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardAttachingQuery(overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as AttachingQueryOptions;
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
  useQueryMock.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

describe('useBoardAttachingQuery', () => {
  it('keys the query as the board’s members let attach', () => {
    expect(getOptions().queryKey).toEqual(['board', 'attaching']);
  });

  it('reads the list from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch([row]);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual([row]);
    expect(fetchMock.mock.calls).toEqual([['/api/board/attaching', { signal }]]);
  });

  it('does not ask again on a timer: the list changes only when a moderator changes it', () => {
    expect(getOptions().refetchInterval).toBeUndefined();
  });

  it('lets the caller hold the read back for a member', () => {
    expect(getOptions({ enabled: false }).enabled).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Forbidden' }, 403);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load who can attach');
  });

  it('throws on a body that is not a list of members', async () => {
    stubFetch([{ userId: 'b'.repeat(24) }]);

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
