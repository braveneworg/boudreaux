/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {
  createPurchase,
  heldPurchaseOf,
  nameSession,
  purchaseIdOfPayment,
  replacePayment,
  type HeldPurchase,
  type ReleasePayment,
} from '../data/purchases.js';
import { getStripe } from '../lib/stripe.js';

/**
 * Whether any of the payment was given back. Part of it counts: the
 * `charge.refunded` handler revokes a purchase for a partial refund too.
 */
const wasRefunded = async (paymentIntentId: string): Promise<boolean> => {
  const { latest_charge: charge } = await getStripe().paymentIntents.retrieve(paymentIntentId, {
    expand: ['latest_charge'],
  });
  return typeof charge === 'object' && charge !== null && charge.amount_refunded > 0;
};

/** Buy a refunded purchase again. Stripe keeps the history of the payment it replaces. */
const buyAgain = async (refunded: HeldPurchase, payment: ReleasePayment): Promise<void> => {
  if (await replacePayment(refunded, payment)) {
    console.info('release_purchase webhook: a refunded purchase was bought again', {
      purchaseId: refunded.id,
      paymentIntentId: payment.paymentIntentId,
      replacedPaymentIntentId: refunded.paymentIntentId,
    });
  }
};

/**
 * The id of the purchase that answers for a payment: the one stored for it
 * before, when Stripe repeats the event, else the one the buyer has of the
 * release, else a new one. The database allows one per user and release, so a
 * second cannot be stored beside the first. An active one is pointed at the
 * new checkout, where the polling endpoint looks for it. A refunded one is
 * bought again.
 *
 * Null when the payment was refunded itself and buys nothing. Stripe is asked
 * before a purchase the buyer has is touched: an old event can be delivered
 * again after its payment was refunded, and must change nothing.
 */
export const storePurchase = async (payment: ReleasePayment): Promise<string | null> => {
  const storedId = await purchaseIdOfPayment(payment.paymentIntentId);
  if (storedId) return storedId;

  const held = await heldPurchaseOf(payment);
  if (!held) return createPurchase(payment);
  if (await wasRefunded(payment.paymentIntentId)) return null;

  if (held.isRefunded) await buyAgain(held, payment);
  else await nameSession(held.id, payment.sessionId);
  return held.id;
};
