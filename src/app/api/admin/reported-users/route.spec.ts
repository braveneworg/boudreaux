// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { AbuseReportService } from '@/lib/services/abuse-report-service';

import { GET } from './route';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/decorators/with-auth', () => ({
  withAdmin:
    (handler: (req: unknown, ctx: unknown, session: unknown) => Promise<Response>) =>
    (req: unknown, ctx: unknown) =>
      handler(req, ctx, { user: { id: 'admin-1', role: 'admin' } }),
}));

vi.mock('@/lib/services/abuse-report-service', () => ({
  AbuseReportService: { listReportedUsers: vi.fn() },
}));

vi.mock('@/lib/utils/logger', () => ({
  loggers: { abuseReports: { error: vi.fn() } },
}));

const get = (search = ''): Promise<Response> =>
  GET(new NextRequest(`http://localhost:3000/api/admin/reported-users${search}`), {
    params: Promise.resolve({}),
  });

beforeEach(() => {
  vi.mocked(AbuseReportService.listReportedUsers).mockReset().mockResolvedValue({
    rows: [],
    nextSkip: null,
  });
});

describe('GET /api/admin/reported-users', () => {
  it('asks for the first page of 24 when the address says nothing', async () => {
    await get();

    expect(AbuseReportService.listReportedUsers).toHaveBeenCalledWith({
      search: undefined,
      skip: 0,
      take: 24,
    });
  });

  it('passes on the search term, the offset and the page size', async () => {
    await get('?search=spam&skip=48&take=10');

    expect(AbuseReportService.listReportedUsers).toHaveBeenCalledWith({
      search: 'spam',
      skip: 48,
      take: 10,
    });
  });

  it('answers each user with their reports and whether they are removed from the board', async () => {
    vi.mocked(AbuseReportService.listReportedUsers).mockResolvedValue({
      rows: [
        {
          userId: 'u1',
          username: 'spammer',
          email: 'spam@example.com',
          reportCount: 3,
          latestReportedAt: new Date('2026-05-10T12:00:00.000Z'),
          chatDisabled: false,
          removedFromBoard: true,
        },
      ],
      nextSkip: 24,
    });

    const response = await get();

    expect(await response.json()).toEqual({
      rows: [
        {
          userId: 'u1',
          username: 'spammer',
          email: 'spam@example.com',
          reportCount: 3,
          latestReportedAt: '2026-05-10T12:00:00.000Z',
          removedFromBoard: true,
        },
      ],
      nextSkip: 24,
    });
  });

  it.each(['?take=0', '?take=101', '?skip=-1', '?skip=abc', `?search=${'x'.repeat(101)}`])(
    'refuses %s with 400 and asks for nothing',
    async (search) => {
      const response = await get(search);

      expect([response.status, vi.mocked(AbuseReportService.listReportedUsers).mock.calls]).toEqual(
        [400, []]
      );
    }
  );

  it('answers 500 without the cause when the list cannot be read', async () => {
    vi.mocked(AbuseReportService.listReportedUsers).mockRejectedValue(new Error('mongo is down'));

    const response = await get();

    expect([response.status, await response.json()]).toEqual([
      500,
      { error: 'The reported members could not be loaded.' },
    ]);
  });
});
