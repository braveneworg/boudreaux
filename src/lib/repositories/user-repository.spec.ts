/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { equalsText } from './_internal/filter-kit';
import { userFilter } from './_internal/user-filter';
import { UserRepository } from './user-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The reads; the writes are in `user-repository-writes.spec.ts`.

const USER_ID = 'a'.repeat(24);
const OTHER_ID = 'b'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');
const STORED = { _id: USER_ID, email: 'a@b.co', username: 'alice', createdAt: AT, updatedAt: AT };

const users = fakeModel();
const accounts = fakeModel();
const sessions = fakeModel();

describe('UserRepository reads', () => {
  beforeEach(() => {
    useFakeModels({ user: users, account: accounts, session: sessions });
  });

  describe.each([
    ['findByEmail', () => UserRepository.findByEmail('a@b.co'), { email: 'a@b.co' }],
    ['findById', () => UserRepository.findById(USER_ID), { _id: USER_ID }],
  ])('%s', (_, read, filter) => {
    it('looks up a user with accounts and sessions', async () => {
      const reading = fakeQuery(STORED);
      const readingAccounts = fakeQuery([{ _id: 'c'.repeat(24), userId: USER_ID }]);
      const readingSessions = fakeQuery([{ _id: 'd'.repeat(24), userId: USER_ID }]);
      users.findOne.mockReturnValueOnce(reading);
      accounts.find.mockReturnValueOnce(readingAccounts);
      sessions.find.mockReturnValueOnce(readingSessions);

      expect(await read()).toMatchObject({
        id: USER_ID,
        email: 'a@b.co',
        phone: null,
        accounts: [{ id: 'c'.repeat(24), userId: USER_ID, scope: null }],
        sessions: [{ id: 'd'.repeat(24), userId: USER_ID, ipAddress: null }],
      });
      expect(users.findOne.mock.calls).toEqual([[filter]]);
      expect(reading.chain).toEqual([['lean']]);
      expect([accounts.find.mock.calls, sessions.find.mock.calls]).toEqual([
        [[{ userId: USER_ID }]],
        [[{ userId: USER_ID }]],
      ]);
      expect([readingAccounts.chain, readingSessions.chain]).toEqual([
        [['sort', { _id: 1 }], ['lean']],
        [['sort', { _id: 1 }], ['lean']],
      ]);
    });

    it('answers null for nobody, and reads no accounts or sessions', async () => {
      users.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await read()).toBeNull();
      expect(accounts.find).not.toHaveBeenCalled();
      expect(sessions.find).not.toHaveBeenCalled();
    });
  });

  describe.each([
    {
      method: 'findIdByEmail',
      read: () => UserRepository.findIdByEmail('a@b.co'),
      filter: { email: 'a@b.co' },
      projection: { _id: 1 },
      stored: { _id: USER_ID },
      expected: { id: USER_ID },
    },
    {
      method: 'findEmailById',
      read: () => UserRepository.findEmailById(USER_ID),
      filter: { _id: USER_ID },
      projection: { email: 1 },
      stored: { _id: USER_ID, email: 'a@b.co' },
      expected: { email: 'a@b.co' },
    },
    {
      method: 'findByUsername',
      read: () => UserRepository.findByUsername('alice'),
      filter: { username: 'alice' },
      projection: { _id: 1, username: 1, email: 1 },
      stored: { _id: USER_ID, username: 'alice', email: 'a@b.co' },
      expected: { id: USER_ID, username: 'alice', email: 'a@b.co' },
    },
    {
      method: 'findRoleByUsername',
      read: () => UserRepository.findRoleByUsername('fan'),
      filter: { username: 'fan' },
      projection: { _id: 1, username: 1, role: 1, banned: 1 },
      stored: { _id: USER_ID, username: 'fan', role: 'user', banned: false },
      expected: { id: USER_ID, username: 'fan', role: 'user', banned: false },
    },
  ])('$method', ({ read, filter, projection, stored, expected }) => {
    it('reads only its own fields', async () => {
      const reading = fakeQuery(stored);
      users.findOne.mockReturnValueOnce(reading);

      expect(await read()).toEqual(expected);
      expect(users.findOne.mock.calls).toEqual([[filter, projection]]);
      expect(reading.chain).toEqual([['lean']]);
    });

    it('answers null for nobody', async () => {
      users.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await read()).toBeNull();
    });
  });

  describe('findRolesByEmail', () => {
    it('reads the role fields of the first two users with the email, whatever its case', async () => {
      const reading = fakeQuery([{ _id: USER_ID, username: null, role: 'user', banned: false }]);
      users.find.mockReturnValueOnce(reading);

      expect(await UserRepository.findRolesByEmail('Fan@Example.com')).toEqual([
        { id: USER_ID, username: null, role: 'user', banned: false },
      ]);
      expect(users.find.mock.calls).toEqual([
        [{ email: equalsText('Fan@Example.com') }, { _id: 1, username: 1, role: 1, banned: 1 }],
      ]);
      expect(reading.chain).toEqual([['sort', { _id: 1 }], ['limit', 2], ['lean']]);
    });
  });

  describe('findUsernamesByIds', () => {
    it('reads only the id and username of the named users', async () => {
      const reading = fakeQuery([{ _id: USER_ID, username: 'alice' }]);
      users.find.mockReturnValueOnce(reading);

      expect(await UserRepository.findUsernamesByIds([USER_ID, OTHER_ID])).toEqual([
        { id: USER_ID, username: 'alice' },
      ]);
      expect(users.find.mock.calls).toEqual([
        [{ _id: { $in: [USER_ID, OTHER_ID] } }, { _id: 1, username: 1 }],
      ]);
      expect(reading.chain).toEqual([['lean']]);
    });

    it('asks the database nothing when no user is named', async () => {
      await expect(UserRepository.findUsernamesByIds([])).resolves.toEqual([]);
      expect(users.find).not.toHaveBeenCalled();
    });
  });

  describe('findAdmins', () => {
    it('queries all admin users with notification fields', async () => {
      const admin = { email: 'a1@x.com', username: 'admin1', allowSmsNotifications: false };
      users.find.mockReturnValueOnce(fakeQuery([{ _id: USER_ID, ...admin }]));

      expect(await UserRepository.findAdmins()).toEqual([{ id: USER_ID, ...admin, phone: null }]);
      expect(users.find.mock.calls).toEqual([
        [{ role: 'admin' }, { _id: 1, email: 1, username: 1, phone: 1, allowSmsNotifications: 1 }],
      ]);
    });
  });

  describe('findSmsOptedInUsers', () => {
    it('queries users who opted in and are reachable by phone', async () => {
      users.find.mockReturnValueOnce(fakeQuery([{ _id: USER_ID, phone: '+15550001234' }]));

      expect(await UserRepository.findSmsOptedInUsers()).toEqual([
        { id: USER_ID, phone: '+15550001234' },
      ]);
      expect(users.find.mock.calls).toEqual([[userFilter.smsReachable, { _id: 1, phone: 1 }]]);
    });
  });

  describe('countSmsOptedIn', () => {
    it('counts users with the shared filter (same as findSmsOptedInUsers)', async () => {
      users.countDocuments.mockReturnValueOnce(fakeQuery(42));

      await expect(UserRepository.countSmsOptedIn()).resolves.toBe(42);
      expect(users.countDocuments.mock.calls).toEqual([[userFilter.smsReachable]]);
    });
  });
});
