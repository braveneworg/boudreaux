// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardTopicView } from '@/lib/types/domain/board';

import { useBoardTopicQuery } from './use-board-topic-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface TopicQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardTopicView | null>;
}

const TOPIC_ID = 'c'.repeat(24);

const topic: BoardTopicView = {
  id: TOPIC_ID,
  title: 'Flexi discs',
  category: 'RECORDS',
  accent: 'orchid',
  creator: null,
  replyCount: 3,
  createdAt: '2026-12-17T10:00:00.000Z',
  description: '',
  descriptionMessage: null,
  tags: ['flexi'],
  participants: [],
  participantCount: 0,
};

const getOptions = (
  id: string | null = TOPIC_ID,
  overrides: QueryOptionsOverride<BoardTopicView | null> = {}
): TopicQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardTopicQuery(id, overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as TopicQueryOptions;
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

describe('useBoardTopicQuery', () => {
  it('keys the query by the topic', () => {
    expect(getOptions().queryKey).toEqual(['board', 'topic', TOPIC_ID]);
  });

  it('reads the topic’s header from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(topic);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual(topic);
    expect(fetchMock.mock.calls).toEqual([[`/api/board/topics/${TOPIC_ID}`, { signal }]]);
  });

  it('answers null for a topic that is no longer listed', async () => {
    stubFetch({ error: 'Not found' }, 404);

    await expect(getOptions().queryFn({})).resolves.toBeNull();
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Internal server error' }, 500);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load the topic');
  });

  it('throws on a body that is not a topic', async () => {
    stubFetch({ id: TOPIC_ID });

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });

  it('asks for nothing while no topic is open, whatever the caller asks', () => {
    expect(getOptions(null).enabled).toBe(false);
    expect(getOptions(null, { enabled: true }).enabled).toBe(false);
  });

  it('asks again every thirty seconds, and lets the caller hold a read back', () => {
    expect(getOptions().refetchInterval).toBe(30_000);
    expect(getOptions(TOPIC_ID, { enabled: false }).enabled).toBe(false);
  });
});
