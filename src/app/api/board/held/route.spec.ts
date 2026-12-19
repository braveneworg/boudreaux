// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardModerationService } from '@/lib/services/board-moderation-service';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardViewer } from '@/lib/types/domain/board';
import { logSecurityEvent } from '@/lib/utils/audit-log';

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
vi.mock('@/lib/services/board-moderation-service', () => ({
  BoardModerationService: { held: vi.fn() },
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
const held = vi.mocked(BoardModerationService.held);

const get = (): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest('http://localhost:3000/api/board/held'), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  vi.mocked(logSecurityEvent).mockClear();
  session.mockReset();
  resolve.mockReset();
  held.mockReset();
});

describe('GET /api/board/held', () => {
  it('answers a moderator the messages awaiting approval', async () => {
    signIn();
    held.mockResolvedValueOnce([]);

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(resolve.mock.calls).toEqual([[user]]);
    expect(held.mock.calls).toEqual([[viewer]]);
  });

  it('answers forbidden to a member the service refuses', async () => {
    signIn();
    held.mockRejectedValueOnce(new BoardForbiddenError());

    const response = await get();

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' });
  });

  it('answers a guest unauthorized, records the refusal, and reads nothing', async () => {
    session.mockResolvedValueOnce(null);

    const response = await get();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'Authentication required' });
    expect(vi.mocked(logSecurityEvent).mock.calls).toMatchObject([
      [{ event: 'api.unauthorized_access', metadata: { status: 401 } }],
    ]);
    expect(held).not.toHaveBeenCalled();
  });

  it('answers a suspended account forbidden, and reads nothing', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get();

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Account suspended' });
    expect(held).not.toHaveBeenCalled();
  });
});
