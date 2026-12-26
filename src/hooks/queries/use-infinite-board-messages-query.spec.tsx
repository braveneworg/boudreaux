// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { InfiniteQueryOptionsOverride } from '@/hooks/query-options';
import type { BoardMessageCursor, BoardMessagePage } from '@/lib/types/domain/board';

import { useInfiniteBoardMessagesQuery } from './use-infinite-board-messages-query';

const useInfiniteQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: (options: unknown) => useInfiniteQueryMock(options),
}));

interface MessagesQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  initialPageParam: BoardMessageCursor | null;
  queryFn: (ctx: {
    pageParam: BoardMessageCursor | null;
    signal?: AbortSignal;
  }) => Promise<BoardMessagePage>;
  getNextPageParam: (lastPage: { before: BoardMessageCursor | null }) => BoardMessageCursor | null;
}

const TOPIC_ID = 'c'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);
const cursor = { at: '2026-12-17T09:00:00.000Z', id: MESSAGE_ID };

const page: BoardMessagePage = {
  rows: [
    {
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
  ],
  before: cursor,
};

const getOptions = (
  topicId: string | null = TOPIC_ID,
  overrides: InfiniteQueryOptionsOverride<BoardMessagePage, BoardMessageCursor | null> = {}
): MessagesQueryOptions => {
  useInfiniteQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useInfiniteBoardMessagesQuery(topicId, overrides));
  return useInfiniteQueryMock.mock.calls.at(-1)?.[0] as MessagesQueryOptions;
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

describe('useInfiniteBoardMessagesQuery', () => {
  it('keys the query by the topic', () => {
    expect(getOptions().queryKey).toEqual(['board', 'messages', TOPIC_ID]);
  });

  it('starts at the newest page and follows each page’s cursor back', () => {
    const options = getOptions();

    expect(options.initialPageParam).toBeNull();
    expect(options.getNextPageParam({ before: cursor })).toEqual(cursor);
    expect(options.getNextPageParam({ before: null })).toBeNull();
  });

  it('reads the newest page of the topic, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(page);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ pageParam: null, signal })).resolves.toEqual(page);
    expect(fetchMock.mock.calls).toEqual([[`/api/board/messages?topic=${TOPIC_ID}`, { signal }]]);
  });

  it('reads the page before a cursor', async () => {
    const fetchMock = stubFetch(page);

    await getOptions().queryFn({ pageParam: cursor });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `/api/board/messages?topic=${TOPIC_ID}&at=2026-12-17T09%3A00%3A00.000Z&id=${MESSAGE_ID}`
    );
  });

  it('asks for nothing while no topic is open, whatever the caller asks', () => {
    expect(getOptions(null).enabled).toBe(false);
    expect(getOptions(null, { enabled: true }).enabled).toBe(false);
  });

  it('asks again every ten seconds, so new messages appear without a refresh', () => {
    expect(getOptions().refetchInterval).toBe(10_000);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Internal server error' }, 500);

    await expect(getOptions().queryFn({ pageParam: null })).rejects.toThrow(
      'Failed to load messages'
    );
  });

  it('throws on a body that is not a page of messages', async () => {
    stubFetch({ rows: [{ id: MESSAGE_ID }], before: null });

    await expect(getOptions().queryFn({ pageParam: null })).rejects.toThrow(/Invalid response/);
  });
});
