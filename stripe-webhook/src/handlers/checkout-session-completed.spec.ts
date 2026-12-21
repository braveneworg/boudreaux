/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { handleCheckoutSessionCompleted } from './checkout-session-completed.js';
import { storePurchase } from './store-purchase.js';
import { emailOfUser, findOrCreateBuyer } from '../data/buyers.js';
import { releaseTitleOf } from '../data/purchases.js';
import { sendPurchaseConfirmationEmail } from '../email/send-purchase-confirmation.js';

import type Stripe from 'stripe';

const { retrieve } = vi.hoisted(() => ({ retrieve: vi.fn() }));
vi.mock('../lib/stripe.js', () => ({
  getStripe: () => ({ checkout: { sessions: { retrieve } } }),
}));
vi.mock('../data/buyers.js', () => ({ findOrCreateBuyer: vi.fn(), emailOfUser: vi.fn() }));
vi.mock('../data/purchases.js', () => ({ releaseTitleOf: vi.fn() }));
vi.mock('./store-purchase.js', () => ({ storePurchase: vi.fn() }));
vi.mock('../email/send-purchase-confirmation.js', () => ({
  sendPurchaseConfirmationEmail: vi.fn(),
}));

const RELEASE_ID = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const USER_ID = 'f6e5d4c3b2a1f6e5d4c3b2a1';
const GUEST_EMAIL = 'guest@example.com';

const sessionWith = (fields: object = {}): Stripe.Checkout.Session =>
  // Safe: the handler reads only these fields of a session.
  ({
    id: 'cs_1',
    mode: 'payment',
    metadata: { type: 'release_purchase', releaseId: RELEASE_ID },
    customer_details: { email: GUEST_EMAIL },
    payment_intent: 'pi_1',
    amount_total: 500,
    currency: 'usd',
    ...fields,
  }) as unknown as Stripe.Checkout.Session;

const MEMBER = {
  metadata: { type: 'release_purchase', releaseId: RELEASE_ID, userId: USER_ID },
  customer_details: null,
};

/** Deliver a completed checkout that Stripe holds with these fields. */
const deliver = async (fields: object = {}): Promise<void> => {
  retrieve.mockResolvedValueOnce(sessionWith(fields));
  await handleCheckoutSessionCompleted(sessionWith(fields));
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.mocked(findOrCreateBuyer).mockResolvedValue('guest-id');
  vi.mocked(storePurchase).mockResolvedValue('purchase-id');
  vi.mocked(releaseTitleOf).mockResolvedValue('Test Release');
  vi.mocked(sendPurchaseConfirmationEmail).mockResolvedValue(true);
});

describe('handleCheckoutSessionCompleted', () => {
  it.each([
    ['a subscription', { mode: 'subscription' }],
    ['another kind of payment', { metadata: { type: 'tip' } }],
  ])('leaves %s alone', async (_name, fields) => {
    await handleCheckoutSessionCompleted(sessionWith(fields));

    expect(retrieve).not.toHaveBeenCalled();
  });

  it('stores nothing for a checkout it cannot read', async () => {
    await deliver({ payment_intent: null });

    expect(storePurchase).not.toHaveBeenCalled();
  });

  it('stores a guest’s purchase under the user with their email', async () => {
    await deliver();

    expect(findOrCreateBuyer).toHaveBeenCalledWith(GUEST_EMAIL);
    expect(storePurchase).toHaveBeenCalledWith({
      userId: 'guest-id',
      releaseId: RELEASE_ID,
      amountTotal: 500,
      currency: 'usd',
      paymentIntentId: 'pi_1',
      sessionId: 'cs_1',
    });
  });

  it('stores a member’s purchase under them, whatever email they paid with', async () => {
    await deliver({ ...MEMBER, customer_details: { email: 'other@example.com' } });

    expect(findOrCreateBuyer).not.toHaveBeenCalled();
    expect(storePurchase).toHaveBeenCalledWith(expect.objectContaining({ userId: USER_ID }));
  });

  it('stores nothing when it cannot tell who bought it', async () => {
    await deliver({ customer_details: null });

    expect(storePurchase).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledOnce();
  });

  it('emails the buyer', async () => {
    await deliver();

    expect(sendPurchaseConfirmationEmail).toHaveBeenCalledWith({
      purchaseId: 'purchase-id',
      customerEmail: GUEST_EMAIL,
      releaseTitle: 'Test Release',
      amountPaidCents: 500,
      releaseId: RELEASE_ID,
    });
  });

  it('emails a member at their own address when the checkout has none', async () => {
    vi.mocked(emailOfUser).mockResolvedValueOnce('member@example.com');

    await deliver(MEMBER);

    expect(sendPurchaseConfirmationEmail).toHaveBeenCalledWith(
      expect.objectContaining({ customerEmail: 'member@example.com' })
    );
  });

  it('keeps the purchase of a member with no address, and emails nobody', async () => {
    vi.mocked(emailOfUser).mockResolvedValueOnce(null);

    await deliver(MEMBER);

    expect(storePurchase).toHaveBeenCalledOnce();
    expect(sendPurchaseConfirmationEmail).not.toHaveBeenCalled();
  });

  it('emails nobody about a payment that was refunded', async () => {
    vi.mocked(storePurchase).mockResolvedValueOnce(null);

    await deliver();

    expect(sendPurchaseConfirmationEmail).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('warns when the email was not sent', async () => {
    vi.mocked(sendPurchaseConfirmationEmail).mockResolvedValueOnce(false);

    await deliver();

    expect(console.warn).toHaveBeenCalledOnce();
  });
});
