/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readCheckout } from './checkout-details.js';

import type Stripe from 'stripe';

const RELEASE_ID = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const USER_ID = 'f6e5d4c3b2a1f6e5d4c3b2a1';

const sessionWith = (fields: object = {}): Stripe.Checkout.Session =>
  // Safe: the module reads only these fields of a session.
  ({
    id: 'cs_1',
    metadata: { type: 'release_purchase', releaseId: RELEASE_ID, userId: USER_ID },
    customer_details: { email: 'buyer@example.com' },
    payment_intent: 'pi_1',
    amount_total: 500,
    currency: 'eur',
    ...fields,
  }) as unknown as Stripe.Checkout.Session;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('readCheckout', () => {
  it('reads the purchase off the session', () => {
    expect(readCheckout(sessionWith(), sessionWith())).toEqual({
      sessionId: 'cs_1',
      releaseId: RELEASE_ID,
      metadataUserId: USER_ID,
      customerEmail: 'buyer@example.com',
      paymentIntentId: 'pi_1',
      amountTotal: 500,
      currency: 'eur',
    });
  });

  it('takes nothing as free, and dollars where no currency is named', () => {
    const retrieved = sessionWith({ amount_total: null, currency: null });

    expect(readCheckout(retrieved, sessionWith())).toMatchObject({
      amountTotal: 0,
      currency: 'usd',
    });
  });

  it.each([
    [
      'the retrieved session',
      { customer_details: null, customer_email: 'a@example.com' },
      {},
      'a@example.com',
    ],
    ['the event', { customer_details: null }, {}, 'buyer@example.com'],
    [
      'the event’s own email field',
      { customer_details: null },
      { customer_details: null, customer_email: 'b@example.com' },
      'b@example.com',
    ],
    ['nowhere', { customer_details: null }, { customer_details: null }, null],
  ])('finds the email in %s', (_name, retrieved, session, expected) => {
    expect(readCheckout(sessionWith(retrieved), sessionWith(session))?.customerEmail).toBe(
      expected
    );
  });

  it('reads the payment when Stripe sends the whole of it', () => {
    const retrieved = sessionWith({ payment_intent: { id: 'pi_2' } });

    expect(readCheckout(retrieved, sessionWith())?.paymentIntentId).toBe('pi_2');
  });

  it.each([
    ['a release id that is none', { metadata: { type: 'release_purchase', releaseId: '$ne' } }],
    ['no metadata', { metadata: null }],
    ['no payment', { payment_intent: null }],
  ])('refuses a session with %s', (_name, retrieved) => {
    expect(readCheckout(sessionWith(retrieved), sessionWith())).toBeNull();
    expect(console.error).toHaveBeenCalledOnce();
  });
});
