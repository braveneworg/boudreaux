// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { boardReadLimiter, searchLimiter } from '@/lib/config/rate-limit-tiers';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import { loggers } from '@/lib/utils/logger';

import { boardCallerRoute, boardInvalidQuery, boardJson } from './board-route';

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

const USER_ID = 'a'.repeat(24);
const SUSPENDED = { user: { id: USER_ID, banned: true } };
const session = vi.mocked(auth);
const check = vi.mocked(boardReadLimiter.check);

const request = (): NextRequest => new NextRequest('http://localhost:3000/api/board/anything');
const context = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  check.mockReset();
  vi.mocked(searchLimiter.check).mockReset();
  vi.mocked(loggers.board.error).mockClear();
});

describe('boardCallerRoute', () => {
  it('hands the read what the board reads of the signed-in user', async () => {
    session.mockResolvedValueOnce({
      user: { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' },
    } as never);
    const read = vi.fn(async () => boardJson({ ok: true }));

    const response = await boardCallerRoute('Viewer', () => read)(request(), context);

    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(read.mock.calls).toEqual([[{ id: USER_ID, username: 'ann', role: 'user' }]]);
  });

  it('hands the read a guest as no user', async () => {
    session.mockResolvedValueOnce(null);
    const read = vi.fn(async () => boardJson({ ok: true }));

    await boardCallerRoute('Viewer', () => read)(request(), context);

    expect(read.mock.calls).toEqual([[null]]);
  });

  it('answers a suspended account not found itself, for a read that never asks who is calling', async () => {
    session.mockResolvedValueOnce(SUSPENDED as never);
    const read = vi.fn(async () => boardJson({ ok: true }));

    const response = await boardCallerRoute('Viewer', () => read)(request(), context);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(read).not.toHaveBeenCalled();
  });

  it('answers what the handler refuses before its read, without reading who is calling', async () => {
    const GET = boardCallerRoute('Messages', () => boardInvalidQuery());

    const response = await GET(request(), context);

    expect(response.status).toBe(400);
    expect(session).not.toHaveBeenCalled();
  });

  it('hands the handler the request and its context', async () => {
    session.mockResolvedValueOnce(null);
    const handler = vi.fn(() => async () => boardJson({ ok: true }));
    const asked = request();

    await boardCallerRoute('Replies', handler)(asked, context);

    expect(handler.mock.calls).toEqual([[asked, context]]);
  });

  it('counts against the board’s own limit', async () => {
    session.mockResolvedValueOnce(null);

    await boardCallerRoute('Viewer', () => async () => boardJson({}))(request(), context);

    expect(check.mock.calls).toEqual([[120, expect.any(String)]]);
  });

  it('counts a search against the search limit', async () => {
    session.mockResolvedValueOnce(null);
    const GET = boardCallerRoute('Search', () => async () => boardJson([]), 'search');

    await GET(request(), context);

    expect(vi.mocked(searchLimiter.check).mock.calls).toEqual([[15, expect.any(String)]]);
    expect(check).not.toHaveBeenCalled();
  });

  it('answers too many requests past the limit, and reads nobody', async () => {
    check.mockRejectedValueOnce(new Error('limit'));
    const handler = vi.fn(() => async () => boardJson({ ok: true }));

    const response = await boardCallerRoute('Viewer', handler)(request(), context);

    expect(response.status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
  });

  it('answers forbidden when a service refuses someone who is not a moderator', async () => {
    session.mockResolvedValueOnce(null);
    const GET = boardCallerRoute('Held messages', () => async () => {
      throw new BoardForbiddenError();
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' });
  });

  it('says nothing of a failed read but that it failed, and logs it', async () => {
    session.mockResolvedValueOnce(null);
    const failure = new Error('connect ECONNREFUSED 10.0.0.5:27017');
    const GET = boardCallerRoute('Viewer', () => async () => {
      throw failure;
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
    expect(vi.mocked(loggers.board.error).mock.calls).toEqual([['Viewer read error', failure]]);
  });

  it('answers a session it could not read as any other failure', async () => {
    const failure = new Error('session store down');
    session.mockRejectedValueOnce(failure);
    const read = vi.fn(async () => boardJson({ ok: true }));

    const response = await boardCallerRoute('Viewer', () => read)(request(), context);

    expect(response.status).toBe(500);
    expect(vi.mocked(loggers.board.error).mock.calls).toEqual([['Viewer read error', failure]]);
    expect(read).not.toHaveBeenCalled();
  });
});
