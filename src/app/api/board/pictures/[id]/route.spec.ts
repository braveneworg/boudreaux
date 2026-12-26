/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardPictureService } from '@/lib/services/board-picture-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import { GET } from './route';

vi.mock('server-only', () => ({}));

// The real `withRateLimit` runs; only the limiters behind it are stubbed.
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardReadLimiter: { check: vi.fn() },
  BOARD_READ_LIMIT: 120,
  searchLimiter: { check: vi.fn() },
  SEARCH_LIMIT: 15,
}));
vi.mock('@/auth', () => ({ auth: vi.fn(async () => null) }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: {
    board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    http: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-picture-service', () => ({
  BoardPictureService: { uploadState: vi.fn(async () => null) },
}));

const ID = 'c'.repeat(24);
const USER_ID = 'a'.repeat(24);
const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };
const viewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID };
const READY = { id: ID, state: 'ready' as const, error: null };

const uploadState = vi.mocked(BoardPictureService.uploadState);

const signIn = (): void => {
  vi.mocked(auth).mockResolvedValueOnce({ user: account } as never);
  vi.mocked(BoardViewerService.resolve).mockResolvedValueOnce(viewer);
};

const get = (id = ID): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/pictures/${id}`), {
      params: Promise.resolve({ id }),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
});

describe('GET /api/board/pictures/[id]', () => {
  it('answers its author where the picture stands, and is never cached', async () => {
    signIn();
    uploadState.mockResolvedValueOnce(READY);

    const response = await get();

    expect([response.status, response.headers.get('Cache-Control')]).toEqual([
      200,
      'private, no-store',
    ]);
    await expect(response.json()).resolves.toEqual(READY);
    expect(uploadState.mock.calls).toEqual([[viewer, ID]]);
  });

  it('answers not found for a picture that is not the caller’s to ask about', async () => {
    signIn();

    expect((await get()).status).toBe(404);
  });

  it('answers a guest not found, and reads nothing', async () => {
    expect([(await get()).status, uploadState.mock.calls]).toEqual([404, []]);
  });

  it('answers not found for an id that is not one, and reads nothing', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: account } as never);

    expect([(await get('nope')).status, uploadState.mock.calls]).toEqual([404, []]);
  });
});
