// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { BoardAttachmentService } from '@/lib/services/board-attachment-service';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
import type { BoardDraftState } from '@/lib/types/domain/board-attachment';
import { BOARD_MEMBER_VIEWER } from '@/test-utils/board-record-fixtures';

import { GET } from './route';

vi.mock('server-only', () => ({}));

// The real `withRateLimit` runs; only the limiters behind it are stubbed.
vi.mock('@/lib/config/rate-limit-tiers', () => ({
  boardReadLimiter: { check: vi.fn() },
  BOARD_READ_LIMIT: 120,
  searchLimiter: { check: vi.fn() },
  SEARCH_LIMIT: 15,
}));
vi.mock('@/auth', () => ({ auth: vi.fn(async () => null) }));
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
vi.mock('@/lib/services/board-attachment-service', () => ({
  BoardAttachmentService: { draft: vi.fn() },
}));

const USER_ID = 'a'.repeat(24);
const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };
const viewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID };
const STATE: BoardDraftState = {
  agreed: true,
  draft: {
    id: 'c'.repeat(24),
    kind: 'AUDIO',
    fileName: 'demo.wav',
    state: 'processing',
    error: null,
    progress: { stage: 'encoding', percent: 40, at: '2026-12-19T10:00:00.000Z' },
  },
};

const draft = vi.mocked(BoardAttachmentService.draft);

const get = (): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest('http://localhost:3000/api/board/attachments/draft'), {
      params: Promise.resolve({}),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
});

describe('GET /api/board/attachments/draft', () => {
  it('answers a member their draft and whether they accepted the agreement', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: account } as never);
    vi.mocked(BoardViewerService.resolve).mockResolvedValueOnce(viewer);
    draft.mockResolvedValueOnce(STATE);

    const response = await get();

    expect([response.status, response.headers.get('Cache-Control')]).toEqual([
      200,
      'private, no-store',
    ]);
    await expect(response.json()).resolves.toEqual(STATE);
    expect(draft.mock.calls).toEqual([[viewer]]);
  });

  it('answers a guest unauthorized, and reads nothing', async () => {
    const response = await get();

    expect([response.status, draft.mock.calls]).toEqual([401, []]);
  });

  it('answers a suspended account forbidden, and reads nothing', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get();

    expect([response.status, draft.mock.calls]).toEqual([403, []]);
  });
});
