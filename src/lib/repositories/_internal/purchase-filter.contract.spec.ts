/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { purchaseFilter } from './purchase-filter';

// Contract: `purchaseFilter` matches exactly the rows the rule says on a real
// MongoDB, for every way `refundedAt` can be stored. Runs only under
// `pnpm run test:db`.

type Storage = 'absent' | 'null' | 'set';

const STORAGES: Storage[] = ['absent', 'null', 'set'];
const SET_AT = new Date('2026-01-01T00:00:00.000Z');

const dateFor = (storage: Storage): Date | null | undefined =>
  storage === 'set' ? SET_AT : storage === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const intentOf = (storage: Storage): string => `${prefix}refundedAt=${storage}`;
let userId = '';

const scope = (): RowMatch<'releasePurchase'> => ({ userId });

const expectIntents = (predicate: (storage: Storage) => boolean): string[] =>
  STORAGES.filter(predicate).map(intentOf).sort();

const findIntents = async (filter: object): Promise<string[]> => {
  const rows = await dataModel('releasePurchase')
    .find({ userId, ...filter }, { stripePaymentIntentId: 1 })
    .lean();
  return rows.map(({ stripePaymentIntentId }) => String(stripePaymentIntentId)).sort();
};

beforeAll(async () => {
  userId = await insertRow('user', { email: `${prefix}@example.com`, name: 'contract' });

  // One purchase per storage, each on its own release (one purchase per user
  // per release). A field given as `undefined` is absent from the document.
  for (const storage of STORAGES) {
    const release = await insertRow('release', {
      title: `${prefix}release:${storage}`,
      releasedOn: SET_AT,
      coverArt: 'https://cdn.example.com/contract.webp',
    });
    await insertRow('releasePurchase', {
      userId,
      releaseId: release,
      amountPaid: 500,
      stripePaymentIntentId: intentOf(storage),
      refundedAt: dateFor(storage),
    });
  }
});

afterAll(async () => {
  await deleteRows('releasePurchase', scope());
  await deleteRows('release', { title: { startsWith: prefix } });
  await deleteRows('user', { id: userId });
});

describe('purchaseFilter (Docker Mongo contract)', () => {
  it('seeds one row per storage', async () => {
    expect(await findIntents({})).toEqual(expectIntents(() => true));
  });

  it('active matches absent and null refundedAt', async () => {
    expect(await findIntents(purchaseFilter.active)).toEqual(
      expectIntents((storage) => storage !== 'set')
    );
  });
});
