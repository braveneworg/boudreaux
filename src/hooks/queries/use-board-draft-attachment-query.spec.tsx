// @vitest-environment happy-dom
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { QueryOptionsOverride } from '@/hooks/query-options';
import type { BoardDraftAttachment, BoardDraftState } from '@/lib/types/domain/board-attachment';

import { useBoardDraftAttachmentQuery } from './use-board-draft-attachment-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface DraftQueryOptions {
  queryKey: unknown[];
  enabled?: boolean;
  refetchInterval: (query: { state: { data?: BoardDraftState } }) => number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardDraftState>;
}

const draft: BoardDraftAttachment = {
  id: 'c'.repeat(24),
  kind: 'VIDEO',
  fileName: 'demo.mp4',
  state: 'processing',
  error: null,
  progress: null,
};
const holding = (state: BoardDraftAttachment['state']): BoardDraftState => ({
  agreed: true,
  draft: { ...draft, state },
});

const getOptions = (overrides: QueryOptionsOverride<BoardDraftState> = {}): DraftQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardDraftAttachmentQuery(overrides));
  return useQueryMock.mock.calls.at(-1)?.[0] as DraftQueryOptions;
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

describe('useBoardDraftAttachmentQuery', () => {
  it('keys the query as the member’s draft, under the board’s root', () => {
    expect(getOptions().queryKey).toEqual(['board', 'draftAttachment']);
  });

  it('reads the draft from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(holding('ready'));
    const { signal } = new AbortController();

    await expect(getOptions().queryFn({ signal })).resolves.toEqual(holding('ready'));
    expect(fetchMock.mock.calls).toEqual([['/api/board/attachments/draft', { signal }]]);
  });

  it('asks again every three seconds while the draft is processing', () => {
    expect(getOptions().refetchInterval({ state: { data: holding('processing') } })).toBe(3000);
  });

  it.each([
    ['is ready', holding('ready')],
    ['failed', holding('failed')],
    ['is not there', { agreed: false, draft: null }],
    ['has not been read yet', undefined],
  ])('asks on no timer when the draft %s', (_state, data) => {
    expect(getOptions().refetchInterval({ state: { data } })).toBe(false);
  });

  it('lets the caller hold the read back for a member who may not attach', () => {
    expect(getOptions({ enabled: false }).enabled).toBe(false);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Authentication required' }, 401);

    await expect(getOptions().queryFn({})).rejects.toThrow('Failed to load your attachment');
  });

  it('throws on a body that is not a draft', async () => {
    stubFetch({ draft: { id: 'x' } });

    await expect(getOptions().queryFn({})).rejects.toThrow(/Invalid response/);
  });
});
