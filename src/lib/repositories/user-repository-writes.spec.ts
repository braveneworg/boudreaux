/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { UserRepository } from './user-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const STORED = { _id: USER_ID, email: 'a@b.co', username: 'alice' };
const ACCOUNT = { _id: 'c'.repeat(24), userId: USER_ID };

const users = fakeModel();
const accounts = fakeModel();
const sessions = fakeModel();

/** Have the next update answer the stored user, who has one account and no session. */
const updateAnswers = (): ReturnType<typeof fakeQuery> => {
  const writing = fakeQuery(STORED);
  users.findOneAndUpdate.mockReturnValueOnce(writing);
  accounts.find.mockReturnValueOnce(fakeQuery([ACCOUNT]));
  sessions.find.mockReturnValueOnce(fakeQuery([]));
  return writing;
};

describe('UserRepository writes', () => {
  beforeEach(() => {
    useFakeModels({ user: users, account: accounts, session: sessions });
  });

  describe('create', () => {
    it('creates a user with the supplied data, who has no account or session yet', async () => {
      users.create.mockResolvedValueOnce({ toObject: () => STORED });
      const data = { email: 'a@b.co', name: 'Admin', role: 'admin', emailVerified: true };

      expect(await UserRepository.create(data)).toMatchObject({
        id: USER_ID,
        email: 'a@b.co',
        accounts: [],
        sessions: [],
      });
      expect(users.create.mock.calls).toEqual([[data]]);
      expect(accounts.find).not.toHaveBeenCalled();
    });
  });

  describe('createGuest', () => {
    const data = { email: 'g@x.io', emailVerified: true, username: 'guest-name' };

    it('creates a guest user returning only the id', async () => {
      users.create.mockResolvedValueOnce({ toObject: () => STORED });

      await expect(UserRepository.createGuest(data)).resolves.toEqual({ id: USER_ID });
      expect(users.create.mock.calls).toEqual([[data]]);
    });

    it('rejects an email another user has as a duplicate', async () => {
      users.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));

      await expect(UserRepository.createGuest(data)).rejects.toMatchObject({
        name: 'DataError',
        code: 'DUPLICATE',
      });
    });
  });

  describe.each([
    [
      'updateUsername',
      'the username',
      () => UserRepository.updateUsername(USER_ID, 'alice'),
      { username: 'alice' },
    ],
    [
      'updateEmail',
      'the email and previousEmail',
      () => UserRepository.updateEmail(USER_ID, 'new@x.io', 'old@x.io'),
      { email: 'new@x.io', previousEmail: 'old@x.io' },
    ],
    [
      'updateEmail',
      'the email opt-in when one is given',
      () => UserRepository.updateEmail(USER_ID, 'new@x.io', 'old@x.io', false),
      { email: 'new@x.io', previousEmail: 'old@x.io', allowEmailNotifications: false },
    ],
    [
      'updateProfile',
      'the profile fields it is given',
      () =>
        UserRepository.updateProfile(USER_ID, {
          name: 'Jane Doe',
          firstName: 'Jane',
          lastName: 'Doe',
          phone: '555-1234',
          addressLine1: '1 Main St',
          addressLine2: undefined,
          city: 'Townsville',
          state: 'NY',
          zipCode: '10001',
          country: 'US',
          allowSmsNotifications: true,
        }),
      {
        name: 'Jane Doe',
        firstName: 'Jane',
        lastName: 'Doe',
        phone: '555-1234',
        addressLine1: '1 Main St',
        city: 'Townsville',
        state: 'NY',
        zipCode: '10001',
        country: 'US',
        allowSmsNotifications: true,
      },
    ],
  ])('%s', (_method, what, write, written) => {
    it(`updates ${what}, answering the user with accounts and sessions`, async () => {
      const writing = updateAnswers();

      expect(await write()).toMatchObject({
        id: USER_ID,
        accounts: [{ id: ACCOUNT._id }],
        sessions: [],
      });
      // `toStrictEqual` tells a field left out from one written as undefined.
      expect(users.findOneAndUpdate.mock.calls).toStrictEqual([
        [{ _id: USER_ID }, { $set: written }, { returnDocument: 'after' }],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });

    it(`rejects ${what} of a user who is not stored as not found`, async () => {
      users.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(write()).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
    });
  });
});
