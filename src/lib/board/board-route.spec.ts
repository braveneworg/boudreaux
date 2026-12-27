// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { boardReadLimiter, searchLimiter } from '@/lib/config/rate-limit-tiers';
import { BoardForbiddenError } from '@/lib/services/board-rules';
import { logSecurityEvent } from '@/lib/utils/audit-log';
import { loggers } from '@/lib/utils/logger';

import {
  boardCaller,
  boardJson,
  boardMemberRoute,
  boardReadRoute,
  boardRedirect,
} from './board-route';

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

const USER_ID = 'a'.repeat(24);
const session = vi.mocked(auth);
const check = vi.mocked(boardReadLimiter.check);

const request = (): NextRequest => new NextRequest('http://localhost:3000/api/board/anything');
const context = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  session.mockReset();
  check.mockReset();
  vi.mocked(searchLimiter.check).mockReset();
  vi.mocked(logSecurityEvent).mockClear();
  vi.mocked(loggers.board.error).mockClear();
});

describe('boardRedirect', () => {
  it('sends the caller on to an address, and is never cached', () => {
    const { status, headers } = boardRedirect('https://files.example/copy.mp4?signed');

    expect([status, headers.get('Location'), headers.get('Cache-Control')]).toEqual([
      302,
      'https://files.example/copy.mp4?signed',
      'private, no-store',
    ]);
  });
});

describe('boardJson', () => {
  it('answers a body that is never cached', async () => {
    const response = boardJson({ rows: [] });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({ rows: [] });
  });
});

describe('boardReadRoute', () => {
  it('answers what the handler answers, within the board’s own limit', async () => {
    const GET = boardReadRoute('Topics', async () => boardJson({ ok: true }));

    const response = await GET(request(), context);

    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(check.mock.calls).toEqual([[120, expect.any(String)]]);
  });

  it('reads no session', async () => {
    const GET = boardReadRoute('Topics', async () => boardJson({ ok: true }));

    await GET(request(), context);

    expect(session).not.toHaveBeenCalled();
  });

  it('counts a search against the search limit', async () => {
    const GET = boardReadRoute('Search', async () => boardJson([]), 'search');

    await GET(request(), context);

    expect(vi.mocked(searchLimiter.check).mock.calls).toEqual([[15, expect.any(String)]]);
    expect(check).not.toHaveBeenCalled();
  });

  it('answers too many requests past the limit, and runs nothing', async () => {
    check.mockRejectedValueOnce(new Error('limit'));
    const handler = vi.fn(async () => boardJson({ ok: true }));

    const response = await boardReadRoute('Topics', handler)(request(), context);

    expect(response.status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
  });

  it('answers forbidden when a service refuses someone who is not a moderator', async () => {
    const GET = boardReadRoute('Held messages', async () => {
      throw new BoardForbiddenError();
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('says nothing of a failure but that it failed, and logs it', async () => {
    const failure = new Error('connect ECONNREFUSED 10.0.0.5:27017');
    const GET = boardReadRoute('Topics', async () => {
      throw failure;
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(vi.mocked(loggers.board.error).mock.calls).toEqual([['Topics read error', failure]]);
  });
});

describe('boardMemberRoute', () => {
  const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };

  it('hands the handler what the board reads of the signed-in member, and the request', async () => {
    session.mockResolvedValueOnce({ user: account } as never);
    const handler = vi.fn(async () => boardJson({ ok: true }));

    const asked = request();

    const response = await boardMemberRoute('Held messages', handler)(asked, context);

    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(handler.mock.calls).toEqual([[{ id: USER_ID, username: 'ann', role: 'user' }, asked]]);
    expect(check.mock.calls).toEqual([[120, expect.any(String)]]);
  });

  it('refuses a guest through the shared gate, which records it, and runs nothing', async () => {
    session.mockResolvedValueOnce(null);
    const handler = vi.fn(async () => boardJson({ ok: true }));

    const response = await boardMemberRoute('Held messages', handler)(request(), context);

    expect(response.status).toBe(401);
    expect(vi.mocked(logSecurityEvent).mock.calls).toMatchObject([
      [{ event: 'api.unauthorized_access' }],
    ]);
    expect(handler).not.toHaveBeenCalled();
  });

  it('answers forbidden when a service refuses someone who is not a moderator', async () => {
    session.mockResolvedValueOnce({ user: account } as never);
    const GET = boardMemberRoute('Held messages', async () => {
      throw new BoardForbiddenError();
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' });
  });

  it('says nothing of a failure but that it failed, and logs it', async () => {
    session.mockResolvedValueOnce({ user: account } as never);
    const failure = new Error('connect ECONNREFUSED 10.0.0.5:27017');
    const GET = boardMemberRoute('Held messages', async () => {
      throw failure;
    });

    const response = await GET(request(), context);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
    expect(vi.mocked(loggers.board.error).mock.calls).toEqual([
      ['Held messages read error', failure],
    ]);
  });
});

describe('boardCaller', () => {
  it('reads a guest as no user', async () => {
    session.mockResolvedValueOnce(null);

    await expect(boardCaller()).resolves.toEqual({ banned: false, user: null });
  });

  it('reads of a signed-in user only what the board needs', async () => {
    session.mockResolvedValueOnce({
      user: { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' },
    } as never);

    await expect(boardCaller()).resolves.toEqual({
      banned: false,
      user: { id: USER_ID, username: 'ann', role: 'user' },
    });
  });

  it('says a suspended account is one, and nothing else of it', async () => {
    session.mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    await expect(boardCaller()).resolves.toEqual({ banned: true });
  });
});
