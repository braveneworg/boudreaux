/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { DataError } from '@/lib/types/domain/errors';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { ArtistRepository } from '../artist-repository';
import { ProducerRepository } from '../producer-repository';
import { ReleaseRepository } from '../release-repository';

// Contract: a real MongoDB failure leaves a repository as a `DataError` with
// the mapped code (ADR-0001). `map-mongo-error.contract.spec.ts` proves the
// mapping; this proves the repositories go through it. The three called here
// are declared through `repository()`, and none of these calls runs a
// transaction, so each failure below is translated at the repository's edge
// and nowhere else (ADR-0037). A repository not yet declared wraps each query
// itself, and its own contract spec holds its codes. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const SET_AT = new Date('2026-01-01T00:00:00.000Z');
const MISSING_ID = '000000000000000000000000';

const release = (suffix: string) => ({
  title: `${prefix}${suffix}`,
  releasedOn: SET_AT,
  coverArt: 'https://cdn.example.com/contract.webp',
});

afterAll(async () => {
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('a repository’s failure (Docker Mongo contract)', () => {
  it('a unique-index violation surfaces as DataError DUPLICATE', async () => {
    await insertRow('release', release('dup'));
    const otherId = await insertRow('release', release('other'));

    const rejection = ReleaseRepository.updateData(otherId, release('dup'));

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'DUPLICATE' });
  });

  it('an update of a missing row surfaces as DataError NOT_FOUND', async () => {
    const rejection = ReleaseRepository.updateData(MISSING_ID, { title: `${prefix}never` });

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('a malformed id surfaces as DataError VALIDATION', async () => {
    const rejection = ReleaseRepository.findById('not-an-object-id');

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('a declared repository’s failure (Docker Mongo contract)', () => {
  it('a malformed id surfaces as DataError VALIDATION', async () => {
    const rejection = ArtistRepository.findById('not-an-object-id');

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('an update of a missing row surfaces as DataError NOT_FOUND', async () => {
    const rejection = ArtistRepository.update(MISSING_ID, { displayName: `${prefix}never` });

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('a malformed id in a read of two queries surfaces as DataError VALIDATION', async () => {
    const rejection = ProducerRepository.findByVideoId('not-an-object-id');

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
