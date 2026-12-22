/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { NO_DOCUMENT, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { UserRepository } from './user-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const USER_ID = 'a'.repeat(24);

const users = fakeModel();

beforeEach(() => {
  useFakeModels({ user: users });
});

describe('UserRepository.findUploadAgreementVersion', () => {
  it('reads only the version the user accepted', async () => {
    users.findOne.mockReturnValueOnce(fakeQuery({ uploadAgreementVersion: 1 }));

    await expect(UserRepository.findUploadAgreementVersion(USER_ID)).resolves.toBe(1);
    expect(users.findOne.mock.calls).toEqual([[{ _id: USER_ID }, { uploadAgreementVersion: 1 }]]);
  });

  it.each([
    ['a user who accepted none', { uploadAgreementVersion: null }],
    ['no such user', null],
  ])('answers null for %s', async (_who, stored) => {
    users.findOne.mockReturnValueOnce(fakeQuery(stored));

    await expect(UserRepository.findUploadAgreementVersion(USER_ID)).resolves.toBeNull();
  });
});

describe('UserRepository.acceptUploadAgreement', () => {
  const at = new Date('2026-11-11T12:00:00.000Z');

  it('records the version accepted and when', async () => {
    const writing = fakeQuery({ matchedCount: 1 });
    users.updateOne.mockReturnValueOnce(writing);

    await expect(UserRepository.acceptUploadAgreement(USER_ID, 1, at)).resolves.toBeUndefined();
    expect(users.updateOne.mock.calls).toEqual([
      [{ _id: USER_ID }, { $set: { uploadAgreementVersion: 1, uploadAgreementAt: at } }],
    ]);
    expect(writing.chain).toEqual([['orFail']]);
  });

  it('rejects a user who is not stored as not found', async () => {
    users.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(UserRepository.acceptUploadAgreement(USER_ID, 1, at)).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });
  });
});
