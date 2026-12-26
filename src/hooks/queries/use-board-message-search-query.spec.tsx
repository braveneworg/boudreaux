// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardMessageMatchView, BoardMessageSearchView } from '@/lib/types/domain/board';

import { useBoardMessageSearchQuery } from './use-board-message-search-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface SearchQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval?: number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardMessageSearchView>;
}

const TOPIC_ID = 'c'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);

const found: BoardMessageMatchView = {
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
  topicTitle: 'Flexi discs',
  bodyText: 'hi',
};
const answer: BoardMessageSearchView = { total: 31, rows: [found] };

const getOptions = (
  term = '@ann',
  overrides: QueryOptionsOverride<BoardMessageSearchView> = {}
): SearchQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardMessageSearchQuery(term, overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as SearchQueryOptions;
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

describe('useBoardMessageSearchQuery', () => {
  it('keys the query by the normalised term', () => {
    expect(getOptions(' @Ann ').queryKey).toEqual(['board', 'messageSearch', '@ann']);
  });

  it('searches for the trimmed term, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(answer);
    const { signal } = new AbortController();

    await expect(getOptions(' flexi discs ').queryFn({ signal })).resolves.toEqual(answer);
    expect(fetchMock.mock.calls).toEqual([
      ['/api/board/messages/search?q=flexi+discs', { signal }],
    ]);
  });

  it('searches nothing for a blank term, whatever the caller asks', () => {
    expect(getOptions('   ').enabled).toBe(false);
    expect(getOptions('', { enabled: true }).enabled).toBe(false);
  });

  it('does not poll: a search is asked once', () => {
    expect(getOptions().refetchInterval).toBeUndefined();
    expect(getOptions().enabled).toBe(true);
  });

  it('throws when the search fails', async () => {
    stubFetch({ error: 'Too many requests. Please try again later.' }, 429);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to search messages');
  });

  it('throws on a body that is not a count and its messages', async () => {
    stubFetch([found]);

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
