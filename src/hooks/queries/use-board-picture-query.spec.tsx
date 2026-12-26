/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { renderHook } from '@testing-library/react';

import type { BoardPictureUploadState } from '@/lib/types/domain/board-picture';

import { useBoardPictureQuery } from './use-board-picture-query';

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => useQueryMock(options),
}));

interface PictureQueryOptions {
  queryKey: unknown[];
  enabled: boolean;
  refetchInterval: (query: { state: { data?: BoardPictureUploadState } }) => number | false;
  queryFn: (ctx: { signal?: AbortSignal }) => Promise<BoardPictureUploadState>;
}

const ID = 'c'.repeat(24);
const standing = (state: BoardPictureUploadState['state']): BoardPictureUploadState => ({
  id: ID,
  state,
  error: null,
});

const optionsFor = (pictureId: string | null): PictureQueryOptions => {
  useQueryMock.mockReturnValue({ isPending: true });
  renderHook(() => useBoardPictureQuery(pictureId));

  return useQueryMock.mock.calls.at(-1)?.[0] as PictureQueryOptions;
};

const stubFetch = (body: unknown, status = 200): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    headers: new Headers(),
    json: async () => body,
  });
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
};

afterEach(() => vi.unstubAllGlobals());

describe('useBoardPictureQuery', () => {
  it('reads one picture from its route, forwarding the abort signal', async () => {
    const fetchMock = stubFetch(standing('ready'));
    const { signal } = new AbortController();

    await expect(optionsFor(ID).queryFn({ signal })).resolves.toEqual(standing('ready'));
    expect(fetchMock.mock.calls).toEqual([[`/api/board/pictures/${ID}`, { signal }]]);
  });

  it('reads nothing while there is no picture', () => {
    expect([optionsFor(null).enabled, optionsFor(ID).enabled]).toEqual([false, true]);
  });

  it.each([
    ['has not been read yet', undefined, 1000],
    ['is processing', standing('processing'), 1000],
    ['is ready', standing('ready'), false],
    ['failed', standing('failed'), false],
  ])('when the picture %s, asks again after: %s', (_state, data, expected) => {
    expect(optionsFor(ID).refetchInterval({ state: { data } })).toBe(expected);
  });

  it('throws when the read fails', async () => {
    stubFetch({ error: 'Not found' }, 404);

    await expect(optionsFor(ID).queryFn({})).rejects.toThrow('Failed to load your picture');
  });
});
