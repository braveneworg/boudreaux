// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardMessageInTopicView } from '@/lib/types/domain/board';

import { useBoardHeldQuery } from './use-board-held-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface HeldQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardMessageInTopicView[]>;
}

const TOPIC_ID = 'c'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);

const held: BoardMessageInTopicView = {
  ...{
    id: MESSAGE_ID,
    topicId: TOPIC_ID,
    isDescription: false,
    parentId: null,
    author: { id: 'a'.repeat(24), username: 'ann', avatarHash: 'f'.repeat(64) },
    hidden: false,
    bodyHtml: '<p>hi</p>',
    status: 'APPROVED',
    hasLink: false,
    upCount: 1,
    downCount: 0,
    myVote: 0,
    replyCount: 2,
    createdAt: '2026-12-17T10:00:00.000Z',
    attachment: null,
    pictures: [],
  },
  status: 'HELD',
  hasLink: true,
  topicTitle: 'Flexi discs',
};

const getOptions = (
  overrides: QueryOptionsOverride<BoardMessageInTopicView[]> = {}
): HeldQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardHeldQuery(overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as HeldQueryOptions;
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

describe('useBoardHeldQuery', () => {
  it('keys the query as the board’s held messages', () => {
    expect(getOptions().queryKey).toEqual(['board', 'held']);
  });

  it('reads the queue from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch([held]);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual([held]);
    expect(fetchMock.mock.calls).toEqual([['/api/board/held', { signal }]]);
  });

  it('asks again every ten seconds, and lets the caller hold it back for a member', () => {
    expect(getOptions().refetchInterval).toBe(10_000);
    expect(getOptions({ enabled: false }).enabled).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Forbidden' }, 403);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load held messages');
  });

  it('throws on a body that is not a list of messages', async () => {
    stubFetch([{ id: MESSAGE_ID }]);

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
