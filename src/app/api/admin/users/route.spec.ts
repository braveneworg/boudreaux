// @vitest-environment node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NextRequest } from 'next/server';

import { AdminUserService } from '@/lib/services/admin-user-service';
import { loggers } from '@/lib/utils/logger';

import { GET } from './route';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/decorators/with-auth', () => ({
  withAdmin:
    (handler: (req: unknown, ctx: unknown, session: unknown) => Promise<Response>) =>
    (req: unknown, ctx: unknown) =>
      handler(req, ctx, { user: { id: 'admin-1', role: 'admin' } }),
}));

vi.mock('@/lib/services/admin-user-service', () => ({
  AdminUserService: { listUsers: vi.fn() },
}));

vi.mock('@/lib/utils/logger', () => ({ loggers: { auth: { error: vi.fn() } } }));

const listUsers = vi.mocked(AdminUserService.listUsers);

const get = (search = ''): Promise<Response> =>
  GET(new NextRequest(`http://localhost:3000/api/admin/users${search}`), {
    params: Promise.resolve({}),
  });

beforeEach(() => {
  listUsers.mockReset().mockResolvedValue({ rows: [], nextSkip: null });
});

describe('GET /api/admin/users', () => {
  it('asks for the first page of 24 when the address says nothing', async () => {
    await get();

    expect(listUsers.mock.calls).toEqual([[{ search: undefined, skip: 0, take: 24 }]]);
  });

  it('passes on the search term, the offset and the page size', async () => {
    await get('?search=fan&skip=48&take=10');

    expect(listUsers.mock.calls).toEqual([[{ search: 'fan', skip: 48, take: 10 }]]);
  });

  it('answers each user with their role, ban and joining day, and where the next page starts', async () => {
    listUsers.mockResolvedValue({
      rows: [
        {
          userId: 'u1',
          username: null,
          email: 'fan@example.com',
          isAdmin: true,
          isBanned: false,
          joinedAt: new Date('2026-05-10T12:00:00.000Z'),
        },
      ],
      nextSkip: 24,
    });

    const response = await get();

    expect([response.status, await response.json()]).toEqual([
      200,
      {
        rows: [
          {
            userId: 'u1',
            username: null,
            email: 'fan@example.com',
            isAdmin: true,
            isBanned: false,
            joinedAt: '2026-05-10T12:00:00.000Z',
          },
        ],
        nextSkip: 24,
      },
    ]);
  });

  it.each(['?take=0', '?take=101', '?skip=-1', '?skip=abc', `?search=${'x'.repeat(101)}`])(
    'refuses %s with 400 and asks for nothing',
    async (search) => {
      const response = await get(search);

      expect([response.status, listUsers.mock.calls]).toEqual([400, []]);
    }
  );

  it('answers 500 without the cause when the list cannot be read, and logs it', async () => {
    const down = new Error('mongo is down');
    listUsers.mockRejectedValue(down);

    const response = await get();

    expect([response.status, await response.json()]).toEqual([
      500,
      { error: 'The users could not be loaded.' },
    ]);
    expect(vi.mocked(loggers.auth.error).mock.calls).toEqual([
      ['The users could not be listed', down],
    ]);
  });
});
