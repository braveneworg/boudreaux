// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardMessageView } from '@/lib/types/domain/board';

import { useBoardRepliesQuery } from './use-board-replies-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface RepliesQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardMessageView[]>;
}

const TOPIC_ID = 'c'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);
const PARENT_ID = 'e'.repeat(24);

const reply: BoardMessageView = {
  isDescription: false,
  ...{
    id: MESSAGE_ID,
    topicId: TOPIC_ID,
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
  parentId: PARENT_ID,
  replyCount: 0,
};

const getOptions = (
  messageId: string | null = PARENT_ID,
  overrides: QueryOptionsOverride<BoardMessageView[]> = {}
): RepliesQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardRepliesQuery(messageId, overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as RepliesQueryOptions;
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

describe('useBoardRepliesQuery', () => {
  it('keys the query by the message the thread is under', () => {
    expect(getOptions().queryKey).toEqual(['board', 'replies', PARENT_ID]);
  });

  it('reads the thread from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch([reply]);
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual([reply]);
    expect(fetchMock.mock.calls).toEqual([
      [`/api/board/messages/${PARENT_ID}/replies`, { signal }],
    ]);
  });

  it('asks for nothing while no thread is open, whatever the caller asks', () => {
    expect(getOptions(null).enabled).toBe(false);
    expect(getOptions(null, { enabled: true }).enabled).toBe(false);
  });

  it('asks again every ten seconds while the thread is open', () => {
    expect(getOptions().refetchInterval).toBe(10_000);
    expect(getOptions().enabled).toBe(true);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Internal server error' }, 500);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load replies');
  });

  it('throws on a body that is not a list of messages', async () => {
    stubFetch([{ id: MESSAGE_ID }]);

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
