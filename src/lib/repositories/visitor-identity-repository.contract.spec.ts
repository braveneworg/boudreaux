/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, findRowIds } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { VisitorIdentityRepository } from './visitor-identity-repository';

// Contract: an anonymous visitor's identity on a real MongoDB. The upsert
// keeps when a visitor was first seen, and a lookup by fingerprint answers the
// visitor seen last. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const repository = new VisitorIdentityRepository();
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const EARLIER = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');
const SHARED = `${prefix}shared`;
const named = (name: string): string => `${prefix}made:${name}`;

let seenLast = '';
let stored = '';

beforeAll(async () => {
  await seed('visitorIdentity', { fingerprintHash: SHARED, lastSeenAt: EARLIER });
  seenLast = await seed('visitorIdentity', { fingerprintHash: SHARED, lastSeenAt: LATER });
  await seed('visitorIdentity', { fingerprintHash: SHARED, lastSeenAt: LONG_AGO });
  stored = await seed('visitorIdentity', {
    visitorId: named('again'),
    firstSeenAt: LONG_AGO,
    lastSeenAt: LONG_AGO,
    createdAt: LONG_AGO,
    updatedAt: LONG_AGO,
  });
});

afterAll(async () => {
  await deleteRows('visitorIdentity', { visitorId: { startsWith: `${prefix}made:` } });
  await removeSeeded();
});

describe('VisitorIdentityRepository (Docker Mongo contract)', () => {
  it('stores a visitor first seen now, and finds them by their id', async () => {
    const visitor = { visitorId: named('new'), fingerprintHash: named('hash') };

    const created = await repository.upsert(visitor, EARLIER);

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      ...visitor,
      firstSeenAt: EARLIER,
      lastSeenAt: EARLIER,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(await repository.findByVisitorId(visitor.visitorId)).toEqual(created);
  });

  it('moves a stored visitor’s fingerprint and last sighting, and nothing else', async () => {
    const visitorId = named('again');

    const { updatedAt, ...updated } = await repository.upsert(
      { visitorId, fingerprintHash: named('moved') },
      LATER
    );

    expect(updated).toEqual({
      id: stored,
      visitorId,
      fingerprintHash: named('moved'),
      firstSeenAt: LONG_AGO,
      lastSeenAt: LATER,
      createdAt: LONG_AGO,
    });
    expect(updatedAt > LONG_AGO).toBe(true);
    expect(await findRowIds('visitorIdentity', { visitorId })).toEqual([stored]);
  });

  it('answers the visitor seen last of those who share a fingerprint', async () => {
    expect((await repository.findByFingerprintHash(SHARED))?.id).toBe(seenLast);
  });

  it('answers null for an id and a fingerprint nobody has', async () => {
    expect([
      await repository.findByVisitorId(named('nobody')),
      await repository.findByFingerprintHash(named('nobody')),
    ]).toEqual([null, null]);
  });
});
