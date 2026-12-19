// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { auth } from '@/auth';
import { boardAttachmentFileUrl } from '@/lib/services/board-attachment-file';
import { BoardViewerService } from '@/lib/services/board-viewer-service';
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
  },
}));
vi.mock('@/lib/services/board-viewer-service', () => ({
  BoardViewerService: { resolve: vi.fn() },
}));
vi.mock('@/lib/services/board-attachment-file', () => ({
  boardAttachmentFileUrl: vi.fn(async () => null),
}));

const ID = 'c'.repeat(24);
const USER_ID = 'a'.repeat(24);
const SIGNED = 'https://private.example/copies/u2/a1/copy.mp4?signed';
const account = { id: USER_ID, username: 'ann', role: 'user', email: 'ann@example.com' };
const viewer = { ...BOARD_MEMBER_VIEWER, id: USER_ID };

const fileUrl = vi.mocked(boardAttachmentFileUrl);

const signIn = (): void => {
  vi.mocked(auth).mockResolvedValueOnce({ user: account } as never);
  vi.mocked(BoardViewerService.resolve).mockResolvedValueOnce(viewer);
};

const get = (id = ID, query = '?part=copy'): Promise<Response> =>
  Promise.resolve(
    GET(new NextRequest(`http://localhost:3000/api/board/attachments/${id}/file${query}`), {
      params: Promise.resolve({ id }),
    })
  );

beforeEach(() => {
  vi.stubEnv('E2E_MODE', '');
});

describe('GET /api/board/attachments/[id]/file', () => {
  it('sends a reader of the message on to the file, and is never cached', async () => {
    signIn();
    fileUrl.mockResolvedValueOnce(SIGNED);

    const response = await get();

    expect([
      response.status,
      response.headers.get('Location'),
      response.headers.get('Cache-Control'),
    ]).toEqual([302, SIGNED, 'private, no-store']);
  });

  it('asks for the part named, as the member signed in', async () => {
    signIn();

    await get(ID, '?part=poster');

    expect(fileUrl.mock.calls).toEqual([[viewer, ID, 'poster']]);
  });

  it('asks as a guest when nobody is signed in', async () => {
    await get();

    expect(fileUrl.mock.calls).toEqual([[null, ID, 'copy']]);
  });

  it('answers not found, with nothing of why, for a file the caller may not have', async () => {
    signIn();

    const response = await get();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Not found' });
  });

  it('answers not found for an id that is not one, and reads nothing', async () => {
    const response = await get('nope', '?part=copy');

    expect([response.status, fileUrl.mock.calls]).toEqual([404, []]);
  });

  it('answers not found for a suspended account, and reads nothing', async () => {
    vi.mocked(auth).mockResolvedValueOnce({ user: { id: USER_ID, banned: true } } as never);

    const response = await get(ID, '?part=copy');

    expect([response.status, fileUrl.mock.calls]).toEqual([404, []]);
  });

  it.each([
    ['no part', ''],
    ['a part that is not one', '?part=upload'],
  ])('answers an invalid query for %s, and reads nothing', async (_what, query) => {
    const response = await get(ID, query);

    expect([response.status, fileUrl.mock.calls]).toEqual([400, []]);
  });

  it('answers a failure with nothing of its cause', async () => {
    fileUrl.mockRejectedValueOnce(new Error('mongo down at 10.0.0.4'));

    const response = await get();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Internal server error' });
  });
});
