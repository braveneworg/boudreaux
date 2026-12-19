// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardAnnouncement } from '@/lib/types/domain/board';

import { useBoardAnnouncementsQuery } from './use-board-announcements-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface AnnouncementsQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardAnnouncement[]>;
}

const announcement: BoardAnnouncement = {
  id: 'b'.repeat(24),
  message: 'New record out Friday',
  sentAt: '2026-12-16T10:00:00.000Z',
  unread: true,
};

const getOptions = (
  overrides: QueryOptionsOverride<BoardAnnouncement[]> = {}
): AnnouncementsQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardAnnouncementsQuery(overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as AnnouncementsQueryOptions;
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

describe('useBoardAnnouncementsQuery', () => {
  it('keys the query as the board’s announcements', () => {
    expect(getOptions().queryKey).toEqual(['board', 'announcements']);
  });

  it('reads the announcements from their route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch([announcement]);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual([announcement]);
    expect(fetchMock.mock.calls).toEqual([['/api/board/announcements', { signal }]]);
  });

  it('lets the caller hold the read back for a guest', () => {
    expect(getOptions({ enabled: false }).enabled).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Unauthorized' }, 401);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load announcements');
  });

  it('throws on a body that is not a list of announcements', async () => {
    stubFetch([{ id: 'x' }]);

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
