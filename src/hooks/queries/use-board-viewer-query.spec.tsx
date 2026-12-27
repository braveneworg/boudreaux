// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardViewerState } from '@/lib/types/domain/board';

import { useBoardViewerQuery } from './use-board-viewer-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface ViewerQueryOptions {
  queryKey: unknown[];
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardViewerState>;
}

const guest: BoardViewerState = {
  viewer: null,
  unreadAnnouncements: 0,
  heldMessages: 0,
  archivedCategories: [],
};

const getOptions = (overrides: QueryOptionsOverride<BoardViewerState> = {}): ViewerQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardViewerQuery(overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as ViewerQueryOptions;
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

describe('useBoardViewerQuery', () => {
  it('keys the query as the board’s viewer', () => {
    expect(getOptions().queryKey).toEqual(['board', 'viewer']);
  });

  it('reads the viewer’s state from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(guest);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual(guest);
    expect(fetchMock.mock.calls).toEqual([['/api/board/viewer', { signal }]]);
  });

  it('asks again every thirty seconds, so a count changes without a refresh', () => {
    expect(getOptions().refetchInterval).toBe(30_000);
  });

  it('lets the caller stop the polling', () => {
    expect(getOptions({ refetchInterval: false }).refetchInterval).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Internal server error' }, 500);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load your board status');
  });

  it('throws on a body that is not a viewer’s state', async () => {
    stubFetch({ viewer: null });

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
