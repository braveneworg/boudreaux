// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardArchiveReads } from '@/lib/services/board-archive-reads';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';

import { GET } from './route';

vi.mock('server-only', () => ({}));

// The real `withRateLimit` runs; only the limiters behind it are stubbed.
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardReadLimiter: { check: vi.fn() },
  BOARD_READ_LIMIT: 120,
  searchLimiter: { check: vi.fn() },
  SEARCH_LIMIT: 15,
}));
vi.mock('@/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/utils/logger', () => ({
  loggers: {
    board: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    http: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    auth: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));
vi.mock('@/lib/utils/audit-log', () => ({
  logSecurityEvent: vi.fn(),
  extractRequestMetadata: vi.fn(() => ({ ip: '203.0.113.7', userAgent: 'vitest' })),
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-archive-reads', () => ({
  BoardArchiveReads: { page: vi.fn(), picks: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };
const user = { id: USER_ID, username: 'ann', role: 'user' };
const viewer: BoardViewer = {
  id: USER_ID,
  username: 'ann',
  isAdmin: false,
  isModerator: false,
  isRemoved: false,
  attaches: 'never',
};
const session = vi.mocked(auth);
const resolve = vi.mocked(BoardViewerService.resolve);

const signIn = (): void => {
  session.mockResolvedValueOnce({ user: account } as never);
  resolve.mockResolvedValueOnce(viewer);
};
const read = vi.mocked(BoardArchiveReads.page);

const get = (query = ''): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/archive${query}`), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  resolve.mockReset();
  read.mockReset();
});

describe('GET /api/board/archive', () => {
  it('answers a moderator the page of the archive they searched for', async () => {
    signIn();
    read.mockResolvedValueOnce({ rows: [], nextSkip: null });

    const response = await get('?search=%20flexi%20&skip=20&take=10');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ rows: [], nextSkip: null });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect([resolve.mock.calls, read.mock.calls]).toEqual([
      [[user]],
      [[viewer, { search: 'flexi', skip: 20, take: 10 }]],
    ]);
  });

  it('reads the first page of everything when nothing is asked for', async () => {
    signIn();
    read.mockResolvedValueOnce({ rows: [], nextSkip: null });

    await get();

    expect(read.mock.calls).toEqual([[viewer, { search: '', skip: 0, take: 20 }]]);
  });

  it.each(['?take=0', '?take=41', '?skip=-1', `?search=${'x'.repeat(81)}`])(
    'refuses %s',
    async (query) => {
      session.mockResolvedValueOnce({ user: account } as never);

      expect((await get(query)).status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    }
  );

  it('answers forbidden to a member the service refuses', async () => {
    signIn();
    read.mockRejectedValueOnce(new BoardForbiddenError());

    expect((await get()).status).toBe(403);
  });

  it('answers a guest 401 and reads nothing', async () => {
    session.mockResolvedValueOnce(null as never);

    expect((await get()).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });
});
