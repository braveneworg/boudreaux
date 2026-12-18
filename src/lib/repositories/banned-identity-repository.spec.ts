/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { prisma } from '@/lib/prisma';

import { banWhere } from './_internal/ban-where';
import { BannedIdentityRepository } from './banned-identity-repository';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    bannedIdentity: { findFirst: vi.fn() },
  },
}));

describe('BannedIdentityRepository.findActiveMatch', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns null without querying when no signals are provided', async () => {
    const result = await BannedIdentityRepository.findActiveMatch({});

    expect(result).toBeNull();
    expect(prisma.bannedIdentity.findFirst).not.toHaveBeenCalled();
  });

  it('builds an OR with only the userId when only userId is given', async () => {
    vi.mocked(prisma.bannedIdentity.findFirst).mockResolvedValue(null);

    await BannedIdentityRepository.findActiveMatch({ userId: 'user-1' });

    expect(prisma.bannedIdentity.findFirst).toHaveBeenCalledWith({
      where: {
        AND: [banWhere.active, { OR: [{ userId: 'user-1' }] }],
      },
      orderBy: { bannedAt: 'desc' },
    });
  });

  it('normalizes email and includes all signals in the OR list', async () => {
    vi.mocked(prisma.bannedIdentity.findFirst).mockResolvedValue({ id: 'b-1' } as never);

    await BannedIdentityRepository.findActiveMatch({
      userId: 'user-1',
      email: '  BadActor@Example.COM ',
      fingerprintHash: 'fp-hash',
    });

    expect(prisma.bannedIdentity.findFirst).toHaveBeenCalledWith({
      where: {
        AND: [
          banWhere.active,
          {
            OR: [
              { userId: 'user-1' },
              { email: 'badactor@example.com' },
              { fingerprintHash: 'fp-hash' },
            ],
          },
        ],
      },
      orderBy: { bannedAt: 'desc' },
    });
  });

  it('skips falsy signals (null/undefined) when assembling OR', async () => {
    vi.mocked(prisma.bannedIdentity.findFirst).mockResolvedValue(null);

    await BannedIdentityRepository.findActiveMatch({
      userId: null,
      email: undefined,
      fingerprintHash: 'fp-hash',
    });

    expect(prisma.bannedIdentity.findFirst).toHaveBeenCalledWith({
      where: {
        AND: [banWhere.active, { OR: [{ fingerprintHash: 'fp-hash' }] }],
      },
      orderBy: { bannedAt: 'desc' },
    });
  });
});
