/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { prisma } from '@/lib/prisma';

import { UserRepository } from './user-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: vi.fn() } } }));

const findUnique = vi.mocked(prisma.user.findUnique);

describe('UserRepository.findUploadAgreementVersion', () => {
  it('reads only the version the user accepted', async () => {
    findUnique.mockResolvedValueOnce({ uploadAgreementVersion: 1 } as never);

    await expect(UserRepository.findUploadAgreementVersion('u1')).resolves.toBe(1);
    expect(findUnique.mock.calls).toEqual([
      [{ where: { id: 'u1' }, select: { uploadAgreementVersion: true } }],
    ]);
  });

  it.each([
    ['a user who accepted none', { uploadAgreementVersion: null }],
    ['no such user', null],
  ])('answers null for %s', async (_who, stored) => {
    findUnique.mockResolvedValueOnce(stored as never);

    await expect(UserRepository.findUploadAgreementVersion('u1')).resolves.toBeNull();
  });
});
