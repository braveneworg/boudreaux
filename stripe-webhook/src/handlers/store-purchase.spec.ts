/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { storePurchase } from './store-purchase.js';
import {
  createPurchase,
  heldPurchaseOf,
  nameSession,
  purchaseIdOfPayment,
  replacePayment,
} from '../data/purchases.js';

// What is stored in MongoDB is pinned by the app's
// `src/lib/stripe-webhook-buy-again.contract.spec.ts`.

const { retrievePayment } = vi.hoisted(() => ({ retrievePayment: vi.fn() }));
vi.mock('../lib/stripe.js', () => ({
  getStripe: () => ({ paymentIntents: { retrieve: retrievePayment } }),
}));
vi.mock('../data/purchases.js', () => ({
  createPurchase: vi.fn(),
  heldPurchaseOf: vi.fn(),
  nameSession: vi.fn(),
  purchaseIdOfPayment: vi.fn(),
  replacePayment: vi.fn(),
}));

const PAYMENT = {
  userId: 'f6e5d4c3b2a1f6e5d4c3b2a1',
  releaseId: 'a1b2c3d4e5f6a1b2c3d4e5f6',
  amountTotal: 900,
  currency: 'usd',
  paymentIntentId: 'pi_new',
  sessionId: 'cs_new',
};
const REFUNDED = { id: 'held', paymentIntentId: 'pi_old', isRefunded: true };
const ACTIVE = { ...REFUNDED, isRefunded: false };

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.mocked(purchaseIdOfPayment).mockResolvedValue(null);
  vi.mocked(heldPurchaseOf).mockResolvedValue(REFUNDED);
  vi.mocked(replacePayment).mockResolvedValue(true);
  retrievePayment.mockResolvedValue({ latest_charge: { amount_refunded: 0 } });
});

describe('storePurchase', () => {
  it('answers the purchase stored for the payment before, and changes nothing', async () => {
    vi.mocked(purchaseIdOfPayment).mockResolvedValueOnce('stored');

    expect(await storePurchase(PAYMENT)).toBe('stored');
    expect(heldPurchaseOf).not.toHaveBeenCalled();
    expect(createPurchase).not.toHaveBeenCalled();
  });

  it('stores a new purchase for a first-time buyer, and asks Stripe nothing', async () => {
    vi.mocked(heldPurchaseOf).mockResolvedValueOnce(null);
    vi.mocked(createPurchase).mockResolvedValueOnce('new');

    expect(await storePurchase(PAYMENT)).toBe('new');
    expect(createPurchase).toHaveBeenCalledWith(PAYMENT);
    expect(retrievePayment).not.toHaveBeenCalled();
  });

  it('gives a refunded purchase to the new payment', async () => {
    expect(await storePurchase(PAYMENT)).toBe('held');
    expect(replacePayment).toHaveBeenCalledWith(REFUNDED, PAYMENT);
    expect(nameSession).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledOnce();
  });

  it('answers the same purchase when another delivery wrote it first', async () => {
    vi.mocked(replacePayment).mockResolvedValueOnce(false);

    expect(await storePurchase(PAYMENT)).toBe('held');
    expect(console.info).not.toHaveBeenCalled();
  });

  it('only points an active purchase at the new checkout', async () => {
    vi.mocked(heldPurchaseOf).mockResolvedValueOnce(ACTIVE);

    expect(await storePurchase(PAYMENT)).toBe('held');
    expect(nameSession).toHaveBeenCalledWith('held', 'cs_new');
    expect(replacePayment).not.toHaveBeenCalled();
  });

  it.each([
    ['a refunded purchase', 'in full', REFUNDED, 900],
    ['a refunded purchase', 'in part', REFUNDED, 100],
    ['an active purchase', 'in full', ACTIVE, 900],
  ])('leaves %s alone when the payment was refunded %s', async (_which, _how, held, amount) => {
    vi.mocked(heldPurchaseOf).mockResolvedValueOnce(held);
    retrievePayment.mockResolvedValueOnce({ latest_charge: { amount_refunded: amount } });

    expect(await storePurchase(PAYMENT)).toBeNull();
    expect(replacePayment).not.toHaveBeenCalled();
    expect(nameSession).not.toHaveBeenCalled();
  });

  it('asks Stripe for the charge with the payment, which leaves it out by itself', async () => {
    await storePurchase(PAYMENT);

    expect(retrievePayment).toHaveBeenCalledWith('pi_new', { expand: ['latest_charge'] });
  });

  it('takes a payment with no charge for one that was not refunded', async () => {
    retrievePayment.mockResolvedValueOnce({ latest_charge: null });

    expect(await storePurchase(PAYMENT)).toBe('held');
  });

  it('fails, so that Stripe retries, when Stripe cannot be asked', async () => {
    retrievePayment.mockRejectedValueOnce(new Error('Stripe is down'));

    await expect(storePurchase(PAYMENT)).rejects.toThrow('Stripe is down');
    expect(replacePayment).not.toHaveBeenCalled();
  });
});
