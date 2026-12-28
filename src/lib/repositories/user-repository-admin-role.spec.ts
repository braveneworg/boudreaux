/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { userFilter } from './_internal/user-filter';
import { UserRepository } from './user-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// What the admins' list of users reads, and the write that makes one an admin.

const USER_ID = 'a'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');
const LISTED = { _id: 1, username: 1, email: 1, role: 1, banned: 1, createdAt: 1 };

const users = fakeModel();

describe('UserRepository, for the admins’ list of users', () => {
  beforeEach(() => {
    useFakeModels({ user: users });
  });

  describe('findPage', () => {
    it('reads a page of the search’s users, the last stored first', async () => {
      const reading = fakeQuery([
        { _id: USER_ID, username: 'alice', email: 'a@b.co', role: 'admin', createdAt: AT },
      ]);
      users.find.mockReturnValueOnce(reading);

      expect(await UserRepository.findPage({ search: 'ali', skip: 24, take: 25 })).toEqual([
        {
          id: USER_ID,
          username: 'alice',
          email: 'a@b.co',
          role: 'admin',
          banned: null,
          createdAt: AT,
        },
      ]);
      expect(users.find.mock.calls).toEqual([[userFilter.matching('ali'), LISTED]]);
      expect(reading.chain).toEqual([['sort', { _id: -1 }], ['skip', 24], ['limit', 25], ['lean']]);
    });

    it('reads everyone when nothing is searched for', async () => {
      users.find.mockReturnValueOnce(fakeQuery([]));

      expect(await UserRepository.findPage({ skip: 0, take: 25 })).toEqual([]);
      expect(users.find.mock.calls).toEqual([[{}, LISTED]]);
    });

    it('asks nothing for a page of none, which MongoDB would read as no limit', async () => {
      expect(await UserRepository.findPage({ skip: 0, take: 0 })).toEqual([]);
      expect(users.find.mock.calls).toEqual([]);
    });
  });

  describe('findRoleById', () => {
    it('reads the role and ban flag of one user', async () => {
      const reading = fakeQuery({ _id: USER_ID, username: 'fan', role: 'user', banned: false });
      users.findOne.mockReturnValueOnce(reading);

      expect(await UserRepository.findRoleById(USER_ID)).toEqual({
        id: USER_ID,
        username: 'fan',
        role: 'user',
        banned: false,
      });
      expect(users.findOne.mock.calls).toEqual([
        [{ _id: USER_ID }, { _id: 1, username: 1, role: 1, banned: 1 }],
      ]);
    });

    it('answers null for nobody', async () => {
      users.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await UserRepository.findRoleById(USER_ID)).toBeNull();
    });
  });

  describe('grantAdminRole', () => {
    it('sets the admin role on the user, only while they are not banned', async () => {
      const writing = fakeQuery({ matchedCount: 1 });
      users.updateOne.mockReturnValueOnce(writing);

      expect(await UserRepository.grantAdminRole(USER_ID)).toBeUndefined();
      expect(users.updateOne.mock.calls).toEqual([
        [{ _id: USER_ID, ...userFilter.notBanned }, { $set: { role: 'admin' } }],
      ]);
      expect(writing.chain).toEqual([['orFail']]);
    });

    it('rejects as not found when no such user, or only a banned one, is stored', async () => {
      users.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(UserRepository.grantAdminRole(USER_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });
});
