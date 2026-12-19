// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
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
vi.mock('@/lib/services/board-message-service', () => ({ BoardMessageService: { page: vi.fn() } }));

const TOPIC_ID = 'c'.repeat(24);
const MESSAGE_ID = 'd'.repeat(24);
const AT = '2026-12-17T10:00:00.000Z';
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
const page = vi.mocked(BoardMessageService.page);
const empty = { rows: [], before: null };

const get = (query: string): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/messages${query}`), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  resolve.mockReset();
  page.mockReset();
});

describe('GET /api/board/messages', () => {
  it('answers a guest the newest page of the topic', async () => {
    session.mockResolvedValueOnce(null);
    page.mockResolvedValueOnce(empty);

    const response = await get(`?topic=${TOPIC_ID}`);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(empty);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(page.mock.calls).toEqual([[TOPIC_ID, null, 30, undefined]]);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('asks as the signed-in member, so they see their own held messages', async () => {
    signIn();
    page.mockResolvedValueOnce(empty);

    await get(`?topic=${TOPIC_ID}`);

    expect(resolve.mock.calls).toEqual([[user]]);
    expect(page.mock.calls).toEqual([[TOPIC_ID, viewer, 30, undefined]]);
  });

  it('asks for the page before a cursor', async () => {
    session.mockResolvedValueOnce(null);
    page.mockResolvedValueOnce(empty);

    await get(`?topic=${TOPIC_ID}&at=${AT}&id=${MESSAGE_ID}`);

    expect(page.mock.calls).toEqual([[TOPIC_ID, null, 30, { at: AT, id: MESSAGE_ID }]]);
  });

  it.each([
    ['no topic', ''],
    ['half a cursor', `?topic=${TOPIC_ID}&at=${AT}`],
  ])('refuses %s and reads nothing', async (_name, query) => {
    const response = await get(query);

    expect(response.status).toBe(400);
    expect(page).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
  });

  it('answers a suspended account not found, and reads nothing', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get(`?topic=${TOPIC_ID}`);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
    expect(page).not.toHaveBeenCalled();
  });
});
