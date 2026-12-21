/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import {
  deleteRows,
  ensureUniqueIndex,
  readDocument,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PurchaseRepository } from './purchase-repository';

// Contract: purchases and the purchase throttle on a real MongoDB, as the
// Stripe webhook and the download gate use them. A purchase is found by
// its payment intent, its session, or its buyer and release while active;
// a second one with the same payment intent is DUPLICATE; the email flag
// and the refund are set once each; the throttle counts, restarts at one,
// and starts a row on the first download. Each case has a buyer of its
// own. Runs only under `pnpm run test:db`.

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

/** A purchase the buyer made of a release of its own, by the repository. */
const purchased = async (fields: { stripeSessionId?: string } = {}) => {
  const userId = buyerOfItsOwn();
  const releaseId = new ObjectId().toHexString();
  const purchase = await PurchaseRepository.create({
    userId,
    releaseId,
    amountPaid: 500,
    currency: 'usd',
    stripePaymentIntentId: unique('pi'),
    ...fields,
  });
  return { userId, releaseId, purchase };
};

beforeAll(async () => {
  await ensureUniqueIndex(
    'releasePurchase',
    ['stripePaymentIntentId'],
    'ReleasePurchase_stripePaymentIntentId_key'
  );
});

afterAll(async () => {
  await deleteRows('releasePurchase', { userId: buyers });
  await deleteRows('releaseDownload', { userId: buyers });
  await removeSeeded();
});

describe('PurchaseRepository purchases (Docker Mongo contract)', () => {
  it('stores a purchase with no email sent and no refund, and returns it', async () => {
    const sessionId = unique('cs');
    const { userId, releaseId, purchase } = await purchased({ stripeSessionId: sessionId });

    expect(purchase).toEqual({
      id: purchase.id,
      userId,
      releaseId,
      amountPaid: 500,
      currency: 'usd',
      stripePaymentIntentId: purchase.stripePaymentIntentId,
      stripeSessionId: sessionId,
      confirmationEmailSentAt: null,
      refundedAt: null,
      purchasedAt: expect.any(Date),
    });
  });

  it('writes no session id when none is given, so its unique index holds no null', async () => {
    const { purchase } = await purchased();

    const stored = await readDocument('releasePurchase', purchase.id);

    expect([purchase.stripeSessionId, Object.keys(stored ?? {})]).toEqual([
      null,
      expect.not.arrayContaining(['stripeSessionId']),
    ]);
  });

  it('refuses a second purchase with the same payment intent as DUPLICATE', async () => {
    const { purchase } = await purchased();

    await expect(
      PurchaseRepository.create({
        userId: buyerOfItsOwn(),
        releaseId: new ObjectId().toHexString(),
        amountPaid: 500,
        currency: 'usd',
        stripePaymentIntentId: purchase.stripePaymentIntentId,
      })
    ).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
  });

  it('finds a purchase by payment intent, by session, and by buyer and release', async () => {
    const sessionId = unique('cs');
    const { userId, releaseId, purchase } = await purchased({ stripeSessionId: sessionId });

    expect([
      await PurchaseRepository.findByPaymentIntentId(purchase.stripePaymentIntentId),
      await PurchaseRepository.findBySessionId(sessionId),
      await PurchaseRepository.findByUserAndRelease(userId, releaseId),
      await PurchaseRepository.findByPaymentIntentId(unique('none')),
      await PurchaseRepository.findBySessionId(unique('none')),
      await PurchaseRepository.findByUserAndRelease(userId, new ObjectId().toHexString()),
    ]).toEqual([purchase, purchase, purchase, null, null, null]);
  });

  it('refunds an active purchase once, after which the buyer has none', async () => {
    const { userId, releaseId, purchase } = await purchased();

    const refunds = [
      await PurchaseRepository.markRefunded(purchase.stripePaymentIntentId),
      await PurchaseRepository.markRefunded(purchase.stripePaymentIntentId),
      await PurchaseRepository.markRefunded(unique('none')),
    ];

    expect({
      refunds,
      refundedAt: (await readRow('releasePurchase', purchase.id, ['refundedAt'])).refundedAt,
      active: await PurchaseRepository.findByUserAndRelease(userId, releaseId),
    }).toEqual({ refunds: [true, false, false], refundedAt: expect.any(Date), active: null });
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

  it('moves a purchase to a new session, and is NOT_FOUND for no purchase', async () => {
    const { purchase } = await purchased({ stripeSessionId: unique('cs') });
    const next = unique('cs');

    const moved = await PurchaseRepository.updateSessionId(purchase.id, next);

    expect(moved).toEqual({ ...purchase, stripeSessionId: next });
    await expect(
      PurchaseRepository.updateSessionId(new ObjectId().toHexString(), next)
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it('deletes a purchase, returning it, and is NOT_FOUND for no purchase', async () => {
    const { purchase } = await purchased();

    expect(await PurchaseRepository.deleteById(purchase.id)).toEqual(purchase);
    expect(
      await PurchaseRepository.findByPaymentIntentId(purchase.stripePaymentIntentId)
    ).toBeNull();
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
