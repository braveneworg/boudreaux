/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { getPrisma } from '../lib/prisma.js';
import { getStripe } from '../lib/stripe.js';

/** A payment for a release, as its checkout reports it. */
export interface ReleasePayment {
  userId: string;
  releaseId: string;
  amountTotal: number;
  currency: string;
  paymentIntentId: string;
  sessionId: string;
}

/**
 * What came of offering the payment to the purchase the buyer already has:
 * - `stored`: that purchase answers for the payment;
 * - `payment-refunded`: the payment was refunded itself and buys nothing;
 * - `none-held`: the buyer has no purchase of the release yet.
 */
export type HeldPurchaseOutcome =
  { kind: 'stored'; purchaseId: string } | { kind: 'payment-refunded' } | { kind: 'none-held' };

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

/**
 * Give a refunded purchase to the new payment. Stripe keeps the history of
 * the payment it replaces.
 */
const replacePayment = async (
  refunded: { id: string; stripePaymentIntentId: string },
  { amountTotal, currency, paymentIntentId, sessionId }: ReleasePayment
): Promise<void> => {
  // Naming the payment read before lets only one of two deliveries at once
  // write. A second write would have the confirmation email sent again.
  const { count } = await getPrisma().releasePurchase.updateMany({
    where: { id: refunded.id, stripePaymentIntentId: refunded.stripePaymentIntentId },
    data: {
      amountPaid: amountTotal,
      currency,
      stripePaymentIntentId: paymentIntentId,
      stripeSessionId: sessionId,
      confirmationEmailSentAt: null,
      refundedAt: null,
      purchasedAt: new Date(),
    },
  });
  if (count > 0) {
    console.info('release_purchase webhook: a refunded purchase was bought again', {
      purchaseId: refunded.id,
      paymentIntentId,
      replacedPaymentIntentId: refunded.stripePaymentIntentId,
    });
  }
};

/**
 * Offer a payment to the purchase of the release the buyer already has. The
 * database allows one per user and release, so another cannot be stored beside
 * it. An active one is pointed at the new checkout, where the polling endpoint
 * looks for it. A refunded one is bought again.
 *
 * Stripe is asked about the payment first. An old event can be delivered again
 * after its payment was refunded, and must change nothing.
 */
export const offerToHeldPurchase = async (
  payment: ReleasePayment
): Promise<HeldPurchaseOutcome> => {
  const { userId, releaseId, paymentIntentId, sessionId } = payment;
  const held = await getPrisma().releasePurchase.findFirst({
    where: { userId, releaseId },
    select: { id: true, stripePaymentIntentId: true, refundedAt: true },
  });
  if (!held) {
    return { kind: 'none-held' };
  }
  if (await wasRefunded(paymentIntentId)) {
    return { kind: 'payment-refunded' };
  }

  if (held.refundedAt) {
    await replacePayment(held, payment);
  } else {
    await getPrisma().releasePurchase.update({
      where: { id: held.id },
      data: { stripeSessionId: sessionId },
    });
  }
  return { kind: 'stored', purchaseId: held.id };
};
