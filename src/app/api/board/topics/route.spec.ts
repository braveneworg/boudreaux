// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardTopicService } from '@/lib/services/board-topic-service';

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
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: { list: vi.fn() } }));

const list = vi.mocked(BoardTopicService.list);

const get = (query = ''): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/topics${query}`), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  list.mockReset();
});

describe('GET /api/board/topics', () => {
  it('answers the first page of the trending list to a bare request', async () => {
    const page = { rows: [], nextSkip: null };
    list.mockResolvedValueOnce(page);

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(page);
    expect(list.mock.calls).toEqual([[{ sort: 'trending', skip: 0, take: 20 }]]);
  });

  it('asks for the order, the page and the search the query names', async () => {
    list.mockResolvedValueOnce({ rows: [], nextSkip: null });

    await get('?sort=recent&skip=20&take=10&search=%20zines%20');

    expect(list.mock.calls).toEqual([[{ sort: 'recent', skip: 20, take: 10, search: 'zines' }]]);
  });

  it.each([
    ['tag=%23Flexi', { kind: 'tag', value: 'flexi' }],
    ['category=tapes_and_cds', { kind: 'category', value: 'TAPES_AND_CDS' }],
    // A page opened before the category was retired still asks for it.
    ['category=records', { kind: 'category', value: 'GENERAL' }],
  ])('asks for the topics with what %s names', async (query, pick) => {
    list.mockResolvedValueOnce({ rows: [], nextSkip: null });

    await get(`?${query}`);

    expect(list.mock.calls).toEqual([[{ sort: 'trending', skip: 0, take: 20, pick }]]);
  });

  it.each(['tag=%23', 'category=polka', 'tag=flexi&category=vinyl', `tag=${'x'.repeat(49)}`])(
    'refuses %s, which names no one tag or category',
    async (query) => {
      const response = await get(`?${query}`);

      expect(response.status).toBe(400);
      expect(list).not.toHaveBeenCalled();
    }
  );

  it('is never cached and reads no session', async () => {
    list.mockResolvedValueOnce({ rows: [], nextSkip: null });

    const response = await get();

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(auth).not.toHaveBeenCalled();
  });

  it('refuses a query of the wrong shape and lists nothing', async () => {
    const response = await get('?sort=loudest');

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'Invalid query' });
    expect(list).not.toHaveBeenCalled();
  });
});
