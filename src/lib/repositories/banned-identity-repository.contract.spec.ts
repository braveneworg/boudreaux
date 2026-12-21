/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BannedIdentityRepository } from './banned-identity-repository';

// Contract: which ban the check at sign-in finds on a real MongoDB. How each
// storage of `unbannedAt` reads is `_internal/ban-filter.contract.spec.ts`.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const EARLIER = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');
const USER_ID = 'a1'.repeat(12);
const EMAIL = `${prefix}banned@example.com`.toLowerCase();
const FINGERPRINT = `${prefix}fingerprint`;
const LIFTED = `${prefix}lifted@example.com`;

const { findActiveMatch } = BannedIdentityRepository;
let byUser = '';
let byEmail = '';
let byFingerprint = '';

beforeAll(async () => {
  byEmail = await seed('bannedIdentity', { email: EMAIL, bannedAt: EARLIER, userId: undefined });
  byUser = await seed('bannedIdentity', { userId: USER_ID, bannedAt: LATER, reason: 'spam' });
  byFingerprint = await seed('bannedIdentity', { fingerprintHash: FINGERPRINT, bannedAt: EARLIER });
  await seed('bannedIdentity', { email: LIFTED, unbannedAt: LATER });
});

afterAll(removeSeeded);

describe('BannedIdentityRepository.findActiveMatch (Docker Mongo contract)', () => {
  it('answers the whole ban', async () => {
    expect(await findActiveMatch({ userId: USER_ID })).toEqual({
      id: byUser,
      userId: USER_ID,
      email: expect.stringContaining(prefix),
      fingerprintHash: null,
      bannedByAdminId: expect.stringMatching(/^[0-9a-f]{24}$/),
      bannedAt: LATER,
      unbannedAt: null,
      reason: 'spam',
    });
  });

  it('matches an email whatever its case and the space around it', async () => {
    expect((await findActiveMatch({ email: ` ${EMAIL.toUpperCase()} ` }))?.id).toBe(byEmail);
  });

  it('matches a fingerprint', async () => {
    expect((await findActiveMatch({ fingerprintHash: FINGERPRINT }))?.id).toBe(byFingerprint);
  });

  it('answers the newest ban when several signals match', async () => {
    const match = await findActiveMatch({
      userId: USER_ID,
      email: EMAIL,
      fingerprintHash: FINGERPRINT,
    });

    expect(match?.id).toBe(byUser);
  });

  it('answers null for a ban that was lifted, and for nobody', async () => {
    expect([
      await findActiveMatch({ email: LIFTED }),
      await findActiveMatch({ email: `${prefix}nobody@example.com` }),
    ]).toEqual([null, null]);
  });
});
