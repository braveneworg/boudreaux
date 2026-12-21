/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { offerToHeldPurchase } from './held-purchase.js';

const findFirst = vi.fn();
const update = vi.fn();
const updateMany = vi.fn();
const retrievePayment = vi.fn();

vi.mock('../lib/prisma.js', () => ({
  getPrisma: () => ({
    releasePurchase: {
      findFirst: (...args: unknown[]) => findFirst(...args),
      update: (...args: unknown[]) => update(...args),
      updateMany: (...args: unknown[]) => updateMany(...args),
    },
  }),
}));

vi.mock('../lib/stripe.js', () => ({
  getStripe: () => ({
    paymentIntents: { retrieve: (...args: unknown[]) => retrievePayment(...args) },
  }),
}));

const PAYMENT = {
  userId: 'f6e5d4c3b2a1f6e5d4c3b2a1',
  releaseId: 'a1b2c3d4e5f6a1b2c3d4e5f6',
  amountTotal: 900,
  currency: 'usd',
  paymentIntentId: 'pi_new',
  sessionId: 'cs_new',
};
const REFUNDED = {
  id: 'purchase-1',
  stripePaymentIntentId: 'pi_old',
  refundedAt: new Date('2026-12-01T10:00:00.000Z'),
};
const ACTIVE = { ...REFUNDED, refundedAt: null };

describe('offerToHeldPurchase', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    findFirst.mockResolvedValue(REFUNDED);
    updateMany.mockResolvedValue({ count: 1 });
    retrievePayment.mockResolvedValue({ latest_charge: { amount_refunded: 0 } });
  });

  it('gives the refunded purchase to the new payment', async () => {
    expect(await offerToHeldPurchase(PAYMENT)).toEqual({
      kind: 'stored',
      purchaseId: 'purchase-1',
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'purchase-1', stripePaymentIntentId: 'pi_old' },
      data: {
        amountPaid: 900,
        currency: 'usd',
        stripePaymentIntentId: 'pi_new',
        stripeSessionId: 'cs_new',
        confirmationEmailSentAt: null,
        refundedAt: null,
        purchasedAt: expect.any(Date),
      },
    });
  });

  it('asks Stripe nothing when the buyer has no purchase of the release', async () => {
    findFirst.mockResolvedValueOnce(null);

    expect(await offerToHeldPurchase(PAYMENT)).toEqual({ kind: 'none-held' });
    expect(retrievePayment).not.toHaveBeenCalled();
  });

  it.each([
    ['in full', 900],
    ['in part', 100],
  ])('changes nothing for a payment refunded %s', async (_how, amount) => {
    retrievePayment.mockResolvedValueOnce({ latest_charge: { amount_refunded: amount } });

    expect(await offerToHeldPurchase(PAYMENT)).toEqual({ kind: 'payment-refunded' });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('asks Stripe for the charge with the payment, which leaves it out by itself', async () => {
    await offerToHeldPurchase(PAYMENT);

    expect(retrievePayment).toHaveBeenCalledWith('pi_new', { expand: ['latest_charge'] });
  });

  it('takes a payment with no charge for one that was not refunded', async () => {
    retrievePayment.mockResolvedValueOnce({ latest_charge: null });

    expect(await offerToHeldPurchase(PAYMENT)).toMatchObject({ kind: 'stored' });
  });

  it('answers with the same purchase when another delivery wrote it first', async () => {
    updateMany.mockResolvedValueOnce({ count: 0 });

    expect(await offerToHeldPurchase(PAYMENT)).toEqual({
      kind: 'stored',
      purchaseId: 'purchase-1',
    });
  });

  it('only points an active purchase at the new checkout', async () => {
    findFirst.mockResolvedValueOnce(ACTIVE);

    expect(await offerToHeldPurchase(PAYMENT)).toEqual({
      kind: 'stored',
      purchaseId: 'purchase-1',
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'purchase-1' },
      data: { stripeSessionId: 'cs_new' },
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('leaves an active purchase as it is when the payment was refunded', async () => {
    findFirst.mockResolvedValueOnce(ACTIVE);
    retrievePayment.mockResolvedValueOnce({ latest_charge: { amount_refunded: 900 } });

    expect(await offerToHeldPurchase(PAYMENT)).toEqual({ kind: 'payment-refunded' });
    expect(update).not.toHaveBeenCalled();
  });

  it('fails, so that Stripe retries, when Stripe cannot be asked', async () => {
    retrievePayment.mockRejectedValueOnce(new Error('Stripe is down'));

    await expect(offerToHeldPurchase(PAYMENT)).rejects.toThrow('Stripe is down');
  });
});
