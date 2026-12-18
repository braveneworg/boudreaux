// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { boardReadLimiter, searchLimiter } from '@/lib/config/rate-limit-tiers';
import { BoardMessageService } from '@/lib/services/board-message-service';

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
    chat: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    http: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
  },
}));
vi.mock('@/lib/utils/audit-log', () => ({ logSecurityEvent: vi.fn() }));
vi.mock('@/lib/services/board-message-service', () => ({
  BoardMessageService: { search: vi.fn() },
}));

const search = vi.mocked(BoardMessageService.search);

const get = (query: string): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/messages/search${query}`), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  search.mockReset();
  vi.mocked(searchLimiter.check).mockReset();
  vi.mocked(boardReadLimiter.check).mockReset();
});

describe('GET /api/board/messages/search', () => {
  it('answers the messages that match the term', async () => {
    search.mockResolvedValueOnce([]);

    const response = await get('?q=%20%40ann%20');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([]);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(search.mock.calls).toEqual([['@ann']]);
  });

  it('counts against the search limit, not the board’s', async () => {
    search.mockResolvedValueOnce([]);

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
  });
});
