// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardTopicService } from '@/lib/services/board-topic-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import { BOARD_MEMBER_VIEWER as viewer } from '@/test-utils/board-record-fixtures';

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
vi.mock('@/lib/services/board-topic-service', () => ({ BoardTopicService: { open: vi.fn() } }));

const TOPIC_ID = 'c'.repeat(24);
const open = vi.mocked(BoardTopicService.open);

const get = (id: string = TOPIC_ID): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/topics/${id}`), {
      params: Promise.resolve({ id }),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
  open.mockReset();
  vi.mocked(auth).mockReset();
});

describe('GET /api/board/topics/[id]', () => {
  it('answers the open topic’s header', async () => {
    const view = { id: TOPIC_ID, title: 'Flexi discs' };
    open.mockResolvedValueOnce(view as never);

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(view);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(open.mock.calls).toEqual([[TOPIC_ID, null]]);
  });

  it('reads it as the signed-in caller may see it: their own description while it is held', async () => {
    const user = { id: viewer.id, username: viewer.username, role: 'user' };
    vi.mocked(auth).mockResolvedValueOnce({ user } as never);
    vi.mocked(BoardViewerService.resolve).mockResolvedValueOnce(viewer);
    open.mockResolvedValueOnce({ id: TOPIC_ID } as never);

    await get();

    expect(vi.mocked(BoardViewerService.resolve).mock.calls).toEqual([[user]]);
    expect(open.mock.calls).toEqual([[TOPIC_ID, viewer]]);
  });

  it('answers not found for a topic that is not listed', async () => {
    open.mockResolvedValueOnce(null);

    const response = await get();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
  });

  it('answers not found for an id that is not one, and reads nothing', async () => {
    const response = await get('flexi');

    expect(response.status).toBe(404);
    expect(open).not.toHaveBeenCalled();
  });
});
