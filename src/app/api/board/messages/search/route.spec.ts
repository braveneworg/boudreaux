// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { boardReadLimiter, searchLimiter } from '@/lib/config/rate-limit-tiers';
import { BoardMessageService } from '@/lib/services/board-message-service';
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
  },
}));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { search: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };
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
const search = vi.mocked(BoardMessageService.search);

const get = (query: string): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/messages/search${query}`), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  resolve.mockReset();
  search.mockReset();
  vi.mocked(searchLimiter.check).mockReset();
  vi.mocked(boardReadLimiter.check).mockReset();
});

describe('GET /api/board/messages/search', () => {
  it('answers the messages that match the term, and how many there are', async () => {
    search.mockResolvedValueOnce({ total: 31, rows: [] });

    const response = await get('?q=%20%40ann%20');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ total: 31, rows: [] });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(search.mock.calls).toEqual([['@ann', null]]);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('searches as the signed-in member, so the results carry their own votes', async () => {
    session.mockResolvedValueOnce({ user: account } as never);
    resolve.mockResolvedValueOnce(viewer);
    search.mockResolvedValueOnce({ total: 0, rows: [] });

    await get('?q=flexi');

    expect(resolve.mock.calls).toEqual([[{ id: USER_ID, username: 'ann', role: 'user' }]]);
    expect(search.mock.calls).toEqual([['flexi', viewer]]);
  });

  it('answers a suspended account not found, and searches nothing', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get('?q=flexi');

    expect(response.status).toBe(404);
    expect(search).not.toHaveBeenCalled();
  });

  it('counts against the search limit, not the board’s', async () => {
    search.mockResolvedValueOnce({ total: 0, rows: [] });

    await get('?q=flexi');

    expect(vi.mocked(searchLimiter.check).mock.calls).toEqual([[15, expect.any(String)]]);
    expect(boardReadLimiter.check).not.toHaveBeenCalled();
  });

  it.each([
    ['no term', ''],
    ['a blank term', '?q=%20%20'],
  ])('refuses %s and searches nothing', async (_name, query) => {
    const response = await get(query);

    expect(response.status).toBe(400);
    expect(search).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
  });
});
