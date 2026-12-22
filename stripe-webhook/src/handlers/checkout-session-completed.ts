/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readCheckout, type CheckoutDetails } from './checkout-details.js';
import { storePurchase } from './store-purchase.js';
import { emailOfUser, findOrCreateBuyer } from '../data/buyers.js';
import { releaseTitleOf } from '../data/purchases.js';
import { sendPurchaseConfirmationEmail } from '../email/send-purchase-confirmation.js';
import { getStripe } from '../lib/stripe.js';

import type Stripe from 'stripe';

export const handleCheckoutSessionCompleted = async (
  session: Stripe.Checkout.Session
): Promise<void> => {
  // Only payment-mode release purchases are handled.
  if (session.mode !== 'payment' || session.metadata?.type !== 'release_purchase') {
    return;
  }
  // Always retrieve the full session — webhook payload may have payment_intent: null.
  const retrieved = await getStripe().checkout.sessions.retrieve(session.id);
  const checkout = readCheckout(retrieved, session);
  if (checkout) await recordPurchase(checkout);
};

/**
 * The buyer's user id: the member who was signed in, else the user with the
 * email of the checkout, made for a first-time guest.
 */
const buyerOf = async ({
  metadataUserId,
  customerEmail,
}: CheckoutDetails): Promise<string | undefined> => {
  if (metadataUserId) return metadataUserId;
  return customerEmail ? findOrCreateBuyer(customerEmail) : undefined;
};

/** Store the purchase and email the buyer. Every step is safe to repeat. */
const recordPurchase = async (checkout: CheckoutDetails): Promise<void> => {
  const { sessionId, releaseId, customerEmail, paymentIntentId, amountTotal, currency } = checkout;

  const userId = await buyerOf(checkout);
  if (!userId) {
    console.error('release_purchase webhook: could not resolve userId (no email available)', {
      sessionId,
      releaseId,
    });
    return;
  }

  const purchaseId = await storePurchase({
    userId,
    releaseId,
    amountTotal,
    currency,
    paymentIntentId,
    sessionId,
  });
  if (!purchaseId) {
    console.warn('release_purchase webhook: the payment was refunded, nothing stored', {
      sessionId,
      paymentIntentId,
    });
    return;
  }

  const releaseTitle = await releaseTitleOf(releaseId);
  const recipient = customerEmail ?? (await emailOfUser(userId));
  if (!recipient) {
    console.error('release_purchase webhook: no email available for confirmation', {
      sessionId,
      purchaseId,
      userId,
    });
    return;
  }

  const emailSent = await sendPurchaseConfirmationEmail({
    purchaseId,
    customerEmail: recipient,
    releaseTitle,
    amountPaidCents: amountTotal,
    releaseId,
  });
  if (!emailSent) {
    console.warn('release_purchase webhook: sendPurchaseConfirmationEmail returned false', {
      purchaseId,
      customerEmail: recipient,
    });
  }
};
