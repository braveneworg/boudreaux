/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';
import { rowsMatching, type FragmentWhere } from '@/test-utils/contract-db/data-library';
import type { RowMatch } from '@/test-utils/contract-db/documents';

import { purchaseFilter, purchaseWhere } from './purchase-where';

// Contract: `purchaseWhere` matches exactly the rows the rule says on a real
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

const findIntents = async (where: FragmentWhere<'releasePurchase'>): Promise<string[]> => {
  const rows = await rowsMatching.releasePurchase(scope(), where);
  return rows.map(({ stripePaymentIntentId }) => stripePaymentIntentId).sort();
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

describe('purchaseWhere (Docker Mongo contract)', () => {
  it('seeds one row per storage', async () => {
    expect(await findIntents({})).toEqual(expectIntents(() => true));
  });

  it('active matches absent and null refundedAt', async () => {
    expect(await findIntents(purchaseWhere.active)).toEqual(
      expectIntents((storage) => storage !== 'set')
    );
  });

  it('a bare null filter misses the absent row (the defect this fragment replaces)', async () => {
    expect(await findIntents({ refundedAt: null })).toEqual([intentOf('null')]);
  });

  it('refunded matches only a set refundedAt', async () => {
    expect(await findIntents(purchaseWhere.refunded)).toEqual(
      expectIntents((storage) => storage === 'set')
    );
  });

  it('the active Mongo filter matches the same rows as the active where', async () => {
    const byFilter = await dataModel('releasePurchase')
      .find({ userId, ...purchaseFilter.active }, { stripePaymentIntentId: 1 })
      .lean();

    expect(byFilter.map(({ stripePaymentIntentId }) => stripePaymentIntentId).sort()).toEqual(
      await findIntents(purchaseWhere.active)
    );
  });
});
