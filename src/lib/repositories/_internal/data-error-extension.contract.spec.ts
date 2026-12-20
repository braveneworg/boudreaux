/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { DataError } from '@/lib/types/domain/errors';
import {
  deleteRows,
  ensureUniqueIndex,
  insertRow,
} from '@/test-utils/contract-db/contract-database';
import { updateInBareTransaction } from '@/test-utils/contract-db/data-library';

import { ReleaseRepository } from '../release-repository';

// Contract: the `data-error-translation` client extension sits on the live
// client path, so a real MongoDB failure leaves a repository as a `DataError`
// with the mapped code — which the unit spec's stub `query` cannot prove.
// Each write here is one whose repository method does not translate the failure
// itself (`runQuery`), so the extension is all that can. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const SET_AT = new Date('2026-01-01T00:00:00.000Z');
const MISSING_ID = '000000000000000000000000';

const release = (suffix: string) => ({
  title: `${prefix}${suffix}`,
  releasedOn: SET_AT,
  coverArt: 'https://cdn.example.com/contract.webp',
});

beforeAll(async () => {
  // The schema declares `Release.title @unique`; a scratch database only has
  // the index once something creates it, so make the duplicate case
  // deterministic here instead of depending on a prior `prisma db push`.
  await ensureUniqueIndex('release', ['title'], 'Release_title_key');
});

afterAll(async () => {
  await deleteRows('release', { title: { startsWith: prefix } });
});

describe('data-error-translation (Docker Mongo contract)', () => {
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

  it('operations inside an interactive transaction are translated too', async () => {
    const rejection = updateInBareTransaction('release', MISSING_ID, {
      title: `${prefix}tx`,
    });

    await expect(rejection).rejects.toBeInstanceOf(DataError);
    await expect(rejection).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
