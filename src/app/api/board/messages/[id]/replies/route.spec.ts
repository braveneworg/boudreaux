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
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { replies: vi.fn() },
}));

const MESSAGE_ID = 'd'.repeat(24);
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
const replies = vi.mocked(BoardMessageService.replies);

const get = (id: string = MESSAGE_ID): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/messages/${id}/replies`), {
      params: Promise.resolve({ id }),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  resolve.mockReset();
  replies.mockReset();
});

describe('GET /api/board/messages/[id]/replies', () => {
  it('answers a guest the public replies under the message', async () => {
    session.mockResolvedValueOnce(null);
    replies.mockResolvedValueOnce([]);

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(replies.mock.calls).toEqual([[MESSAGE_ID, null]]);
  });

  it('asks as the signed-in member', async () => {
    signIn();
    replies.mockResolvedValueOnce([]);

    await get();

    expect(resolve.mock.calls).toEqual([[user]]);
    expect(replies.mock.calls).toEqual([[MESSAGE_ID, viewer]]);
  });

  it('answers not found for an id that is not one, and reads nothing', async () => {
    session.mockResolvedValueOnce(null);

    const response = await get('first');

    expect(response.status).toBe(404);
    expect(replies).not.toHaveBeenCalled();
  });

  it('answers a suspended account not found, and reads nothing', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
    expect(replies).not.toHaveBeenCalled();
  });
});
