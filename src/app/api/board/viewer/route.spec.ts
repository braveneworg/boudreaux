// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardViewerService } from '@/lib/services/board-viewer-service';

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
  BoardViewerService: { state: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const session = vi.mocked(auth);
const state = vi.mocked(BoardViewerService.state);
const guest = { viewer: null, unreadAnnouncements: 0, heldMessages: 0, archivedCategories: [] };

const get = (): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest('http://localhost:3000/api/board/viewer'), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  state.mockReset();
});

describe('GET /api/board/viewer', () => {
  it('answers a guest as nobody, with nothing unread', async () => {
    session.mockResolvedValueOnce(null);
    state.mockResolvedValueOnce(guest);

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(guest);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(state.mock.calls).toEqual([[null]]);
  });

  it('asks for the signed-in member’s state by what the board reads of them', async () => {
    session.mockResolvedValueOnce({
      user: { id: USER_ID, username: 'ann', role: 'admin', email: 'ann@example.com' },
    } as never);
    state.mockResolvedValueOnce({ ...guest, unreadAnnouncements: 2 });

    const response = await get();

    await expect(response.json()).resolves.toMatchObject({ unreadAnnouncements: 2 });
    expect(state.mock.calls).toEqual([[{ id: USER_ID, username: 'ann', role: 'admin' }]]);
  });

  it('answers a suspended account not found, and reads nothing', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
    expect(state).not.toHaveBeenCalled();
  });
});
