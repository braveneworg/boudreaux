/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PurchaseRepository } from './purchase-repository';

// Contract: purchases and the purchase throttle on a real MongoDB, as the
// purchase status poll and the download gate use them. A purchase is found
// by its session, or by its buyer and release while active; the email flag
// is set once; the throttle counts, restarts at one, and starts a row on
// the first download. The repository stores no purchase (ADR-0038), so each
// case seeds one, for a buyer of its own. What the Stripe webhook stores is
// asserted in `src/lib/stripe-webhook*.contract.spec.ts`. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const buyers: string[] = [];
const NOT_FOUND = { name: 'DataError', code: 'NOT_FOUND' };
const AT = new Date('2026-03-01T00:00:00.000Z');

const buyerOfItsOwn = (): string => {
  const userId = new ObjectId().toHexString();
  buyers.push(userId);
  return userId;
};

const unique = (name: string): string => `${prefix}${name}:${randomUUID()}`;

/** A stored purchase the buyer made of a release of its own, and the row the repository answers for it. */
const purchased = async (fields: { refundedAt?: Date } = {}) => {
  const userId = buyerOfItsOwn();
  const releaseId = new ObjectId().toHexString();
  const payment = { stripePaymentIntentId: unique('pi'), stripeSessionId: unique('cs') };
  const id = await seed('releasePurchase', {
    userId,
    releaseId,
    ...payment,
    confirmationEmailSentAt: null,
    refundedAt: null,
    ...fields,
  });
  const purchase = {
    id,
    userId,
    releaseId,
    amountPaid: 500,
    currency: 'usd',
    ...payment,
    confirmationEmailSentAt: null,
    refundedAt: fields.refundedAt ?? null,
    purchasedAt: expect.any(Date),
  };
  return { userId, releaseId, purchase };
};

afterAll(async () => {
  await deleteRows('releasePurchase', { userId: buyers });
  await deleteRows('releaseDownload', { userId: buyers });
  await removeSeeded();
});

describe('PurchaseRepository purchases (Docker Mongo contract)', () => {
  it('finds a purchase by session, and by buyer and release', async () => {
    const { userId, releaseId, purchase } = await purchased();

    expect([
      await PurchaseRepository.findBySessionId(purchase.stripeSessionId),
      await PurchaseRepository.findByUserAndRelease(userId, releaseId),
      await PurchaseRepository.findBySessionId(unique('none')),
      await PurchaseRepository.findByUserAndRelease(userId, new ObjectId().toHexString()),
    ]).toEqual([purchase, purchase, null, null]);
  });

  it('finds a refunded purchase by session, and none for its buyer and release', async () => {
    const { userId, releaseId, purchase } = await purchased({ refundedAt: AT });

    expect([
      await PurchaseRepository.findBySessionId(purchase.stripeSessionId),
      await PurchaseRepository.findByUserAndRelease(userId, releaseId),
    ]).toEqual([purchase, null]);
  });

  it('marks the confirmation email sent once, and again after a reset', async () => {
    const { purchase } = await purchased();

    const marks = [
      await PurchaseRepository.markEmailSent(purchase.id),
      await PurchaseRepository.markEmailSent(purchase.id),
    ];
    await PurchaseRepository.resetEmailSent(purchase.id);
    marks.push(await PurchaseRepository.markEmailSent(purchase.id));

    expect(marks).toEqual([true, false, true]);
  });

  it('deletes a purchase, returning it, and is NOT_FOUND for no purchase', async () => {
    const { purchase } = await purchased();

    expect(await PurchaseRepository.deleteById(purchase.id)).toEqual(purchase);
    expect(await PurchaseRepository.findBySessionId(purchase.stripeSessionId)).toBeNull();
    await expect(PurchaseRepository.deleteById(purchase.id)).rejects.toMatchObject(NOT_FOUND);
  });

  it('finds a user’s id by email, and none for an unknown email', async () => {
    const email = `${unique('buyer')}@example.com`;
    const userId = await seed('user', { email });

    expect([
      await PurchaseRepository.findUserByEmail(email),
      await PurchaseRepository.findUserByEmail(`${unique('nobody')}@example.com`),
    ]).toEqual([{ id: userId }, null]);
  });
});

describe('PurchaseRepository download throttle (Docker Mongo contract)', () => {
  it('starts at one, counts on, restarts at one, and stamps each download', async () => {
    const userId = buyerOfItsOwn();
    const releaseId = new ObjectId().toHexString();
    const later = new Date('2026-03-02T00:00:00.000Z');
    const record = () => PurchaseRepository.getDownloadRecord(userId, releaseId);

    const before = await record();
    await PurchaseRepository.recordPurchasedDownload(userId, releaseId, {
      restart: false,
      now: AT,
    });
    const first = await record();
    await PurchaseRepository.recordPurchasedDownload(userId, releaseId, {
      restart: false,
      now: AT,
    });
    const counted = await record();
    await PurchaseRepository.recordPurchasedDownload(userId, releaseId, {
      restart: true,
      now: later,
    });
    const restarted = await record();

    expect({ before, first, counted, restarted }).toEqual({
      before: null,
      first: { id: expect.any(String), userId, releaseId, downloadCount: 1, lastDownloadedAt: AT },
      counted: expect.objectContaining({ downloadCount: 2, lastDownloadedAt: AT }),
      restarted: expect.objectContaining({ downloadCount: 1, lastDownloadedAt: later }),
    });
  });
});
