/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { banFilter } from './_internal/ban-filter';
import { BannedIdentityRepository } from './banned-identity-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const USER_ID = 'a'.repeat(24);
const BAN = {
  _id: 'b'.repeat(24),
  email: 'badactor@example.com',
  bannedByAdminId: 'c'.repeat(24),
  bannedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const bans = fakeModel();

describe('BannedIdentityRepository.findActiveMatch', () => {
  beforeEach(() => {
    useFakeModels({ bannedIdentity: bans });
  });

  it('returns null without querying when no signals are provided', async () => {
    const result = await BannedIdentityRepository.findActiveMatch({});

    expect(result).toBeNull();
    expect(bans.findOne).not.toHaveBeenCalled();
  });

  it('builds an $or with only the userId when only userId is given', async () => {
    const reading = fakeQuery(null);
    bans.findOne.mockReturnValueOnce(reading);

    expect(await BannedIdentityRepository.findActiveMatch({ userId: USER_ID })).toBeNull();
    expect(bans.findOne.mock.calls).toEqual([
      [{ $and: [banFilter.active, { $or: [{ userId: USER_ID }] }] }],
    ]);
    expect(reading.chain).toEqual([['sort', { bannedAt: -1 }], ['lean']]);
  });

  it('normalizes email and includes all signals in the $or list', async () => {
    bans.findOne.mockReturnValueOnce(fakeQuery(BAN));

    const match = await BannedIdentityRepository.findActiveMatch({
      userId: USER_ID,
      email: '  BadActor@Example.COM ',
      fingerprintHash: 'fp-hash',
    });

    const { _id, ...stored } = BAN;
    expect(match).toEqual({
      id: _id,
      ...stored,
      userId: null,
      fingerprintHash: null,
      unbannedAt: null,
      reason: null,
    });
    expect(bans.findOne.mock.calls).toEqual([
      [
        {
          $and: [
            banFilter.active,
            {
              $or: [
                { userId: USER_ID },
                { email: 'badactor@example.com' },
                { fingerprintHash: 'fp-hash' },
              ],
            },
          ],
        },
      ],
    ]);
  });

  it('skips falsy signals (null/undefined) when assembling $or', async () => {
    bans.findOne.mockReturnValueOnce(fakeQuery(null));

    await BannedIdentityRepository.findActiveMatch({
      userId: null,
      email: undefined,
      fingerprintHash: 'fp-hash',
    });

    expect(bans.findOne.mock.calls).toEqual([
      [{ $and: [banFilter.active, { $or: [{ fingerprintHash: 'fp-hash' }] }] }],
    ]);
  });

  it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
    bans.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

    await expect(
      BannedIdentityRepository.findActiveMatch({ userId: USER_ID })
    ).rejects.toMatchObject({ name: 'DataError', code: 'UNAVAILABLE' });
  });
});
