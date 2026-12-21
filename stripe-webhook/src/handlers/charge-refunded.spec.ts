/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { markRefunded } from '../data/purchases.js';
import { handleChargeRefunded } from './charge-refunded.js';

import type Stripe from 'stripe';

vi.mock('../data/purchases.js', () => ({ markRefunded: vi.fn() }));

const chargeOf = (payment_intent: unknown): Stripe.Charge =>
  // Safe: the handler reads only these fields of a charge.
  ({ id: 'ch_1', payment_intent }) as unknown as Stripe.Charge;

beforeEach(() => {
  for (const method of ['error', 'info', 'warn'] as const) {
    vi.spyOn(console, method).mockImplementation(() => undefined);
  }
  vi.mocked(markRefunded).mockResolvedValue(true);
});

describe('handleChargeRefunded', () => {
  it.each([['pi_1'], [{ id: 'pi_1' }]])('refunds the purchase of payment %j', async (payment) => {
    await handleChargeRefunded(chargeOf(payment));

    expect(markRefunded).toHaveBeenCalledWith('pi_1');
    expect(console.info).toHaveBeenCalledOnce();
  });

  it('warns of a payment with no purchase left to refund', async () => {
    vi.mocked(markRefunded).mockResolvedValueOnce(false);

    await handleChargeRefunded(chargeOf('pi_1'));

    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('changes nothing for a charge that names no payment', async () => {
    await handleChargeRefunded(chargeOf(null));

    expect(markRefunded).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledOnce();
  });
});
