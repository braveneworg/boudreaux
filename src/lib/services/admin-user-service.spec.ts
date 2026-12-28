/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UserRepository } from '@/lib/repositories/user-repository';
import type { UserListRecord, UserRoleRecord } from '@/lib/types/domain/user';
import { loggers } from '@/lib/utils/logger';

import { AdminUserService } from './admin-user-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findPage: vi.fn(), findRoleById: vi.fn(), grantAdminRole: vi.fn() },
}));
vi.mock('@/lib/utils/logger', () => ({ loggers: { audit: { info: vi.fn() } } }));

const USER_ID = 'a'.repeat(24);
const ADMIN_ID = 'b'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');

const findPage = vi.mocked(UserRepository.findPage);
const findRoleById = vi.mocked(UserRepository.findRoleById);
const grantAdminRole = vi.mocked(UserRepository.grantAdminRole);

const listed = (id: string, fields: Partial<UserListRecord> = {}): UserListRecord => ({
  id,
  username: `user-${id}`,
  email: `${id}@example.com`,
  role: 'user',
  banned: false,
  createdAt: AT,
  ...fields,
});

const stored = (fields: Partial<UserRoleRecord> = {}): UserRoleRecord => ({
  id: USER_ID,
  username: 'fan',
  role: 'user',
  banned: false,
  ...fields,
});

/** What the repository rejects with when its write matched nobody. */
const notFound = (): Error =>
  Object.assign(new Error('No user'), { name: 'DataError', code: 'NOT_FOUND' });

beforeEach(() => {
  findPage.mockReset();
  findRoleById.mockReset();
  grantAdminRole.mockReset();
});

describe('AdminUserService.listUsers', () => {
  it('answers a full page, and where the next starts when a user lies past it', async () => {
    findPage.mockResolvedValueOnce([listed('1'), listed('2'), listed('3')]);

    const page = await AdminUserService.listUsers({ search: 'fan', skip: 4, take: 2 });

    expect(page.rows.map(({ userId }) => userId)).toEqual(['1', '2']);
    expect(page.nextSkip).toBe(6);
    // One more than the page, to learn whether another page follows.
    expect(findPage.mock.calls).toEqual([[{ search: 'fan', skip: 4, take: 3 }]]);
  });

  it('answers no next page when the list ends on this one', async () => {
    findPage.mockResolvedValueOnce([listed('1'), listed('2')]);

    expect(await AdminUserService.listUsers({ skip: 0, take: 2 })).toMatchObject({
      rows: [{ userId: '1' }, { userId: '2' }],
      nextSkip: null,
    });
  });

  it('says of each user who they are, when they joined, and whether admin or banned', async () => {
    findPage.mockResolvedValueOnce([
      listed('1', { role: 'admin' }),
      listed('2', { banned: true, username: null }),
      listed('3', { role: null, banned: null }),
    ]);

    expect((await AdminUserService.listUsers({ skip: 0, take: 5 })).rows).toEqual([
      {
        userId: '1',
        username: 'user-1',
        email: '1@example.com',
        isAdmin: true,
        isBanned: false,
        joinedAt: AT,
      },
      {
        userId: '2',
        username: null,
        email: '2@example.com',
        isAdmin: false,
        isBanned: true,
        joinedAt: AT,
      },
      {
        userId: '3',
        username: 'user-3',
        email: '3@example.com',
        isAdmin: false,
        isBanned: false,
        joinedAt: AT,
      },
    ]);
  });
});

describe('AdminUserService.makeAdmin', () => {
  it('makes a user an admin, and records who did it', async () => {
    findRoleById.mockResolvedValueOnce(stored());
    grantAdminRole.mockResolvedValueOnce(undefined);

    expect(await AdminUserService.makeAdmin(USER_ID, ADMIN_ID)).toBe('made');
    expect(grantAdminRole.mock.calls).toEqual([[USER_ID]]);
    expect(vi.mocked(loggers.audit.info).mock.calls).toEqual([
      ['A user was made an admin', { userId: USER_ID, byUserId: ADMIN_ID }],
    ]);
  });

  it.each([
    ['nobody', null, 'not-found'],
    ['a user who is an admin already', stored({ role: 'admin' }), 'already-admin'],
    ['a banned user', stored({ banned: true }), 'banned'],
    // An admin who is banned stays an admin: nothing is left to grant.
    ['a banned admin', stored({ role: 'admin', banned: true }), 'already-admin'],
  ] as const)('writes nothing for %s', async (_, found, outcome) => {
    findRoleById.mockResolvedValueOnce(found);

    expect(await AdminUserService.makeAdmin(USER_ID, ADMIN_ID)).toBe(outcome);
    expect(grantAdminRole.mock.calls).toEqual([]);
    expect(vi.mocked(loggers.audit.info).mock.calls).toEqual([]);
  });

  it.each([
    ['banned', stored({ banned: true }), 'banned'],
    ['deleted', null, 'not-found'],
  ] as const)(
    'says so of a user who was %s between the read and the write',
    async (_, foundAfter, outcome) => {
      findRoleById.mockResolvedValueOnce(stored()).mockResolvedValueOnce(foundAfter);
      grantAdminRole.mockRejectedValueOnce(notFound());

      expect(await AdminUserService.makeAdmin(USER_ID, ADMIN_ID)).toBe(outcome);
      expect(vi.mocked(loggers.audit.info).mock.calls).toEqual([]);
    }
  );

  it('lets through a write that matched nobody when the user still reads as grantable', async () => {
    findRoleById.mockResolvedValueOnce(stored()).mockResolvedValueOnce(stored());
    grantAdminRole.mockRejectedValueOnce(notFound());

    await expect(AdminUserService.makeAdmin(USER_ID, ADMIN_ID)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('lets any other failure of the write through, and records nothing', async () => {
    const down = Object.assign(new Error('down'), { name: 'DataError', code: 'UNAVAILABLE' });
    findRoleById.mockResolvedValueOnce(stored());
    grantAdminRole.mockRejectedValueOnce(down);

    await expect(AdminUserService.makeAdmin(USER_ID, ADMIN_ID)).rejects.toBe(down);
    expect(findRoleById.mock.calls).toEqual([[USER_ID]]);
    expect(vi.mocked(loggers.audit.info).mock.calls).toEqual([]);
  });
});
