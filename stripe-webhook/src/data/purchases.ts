/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { dataModel, isDuplicate } from '../lib/database.js';

/** A purchase Stripe confirmed, as it is stored. */
export interface ConfirmedPurchase {
  userId: string;
  releaseId: string;
  amountTotal: number;
  currency: string;
  paymentIntentId: string;
  sessionId: string;
}

/** The id of the first purchase matched, or null when there is none. */
const purchaseIdBy = async (
  filter:
    { stripePaymentIntentId: string } | { userId: string; releaseId: string; refundedAt: null }
): Promise<string | null> => {
  const purchases = await dataModel('releasePurchase');
  const found = await purchases.findOne(filter, { _id: 1 }).lean();
  return found ? String(found._id) : null;
};

/** Name the newest checkout on a purchase, so the page that polls for it finds it. */
const nameSession = async (purchaseId: string, sessionId: string): Promise<void> => {
  const purchases = await dataModel('releasePurchase');
  await purchases.updateOne({ _id: purchaseId }, { $set: { stripeSessionId: sessionId } });
};

/** The buyer's purchase of the release that was not refunded, named after this checkout. */
const heldPurchaseId = async ({
  userId,
  releaseId,
  sessionId,
}: ConfirmedPurchase): Promise<string | null> => {
  // `null` matches a purchase stored without the field too.
  const purchaseId = await purchaseIdBy({ userId, releaseId, refundedAt: null });
  if (purchaseId) await nameSession(purchaseId, sessionId);
  return purchaseId;
};

/**
 * The purchase another delivery of the event stored first, named after this
 * checkout, or null when none did.
 */
const racedPurchaseId = async (purchase: ConfirmedPurchase): Promise<string | null> => {
  const purchaseId = await purchaseIdBy({ stripePaymentIntentId: purchase.paymentIntentId });
  if (!purchaseId) return heldPurchaseId(purchase);
  await nameSession(purchaseId, purchase.sessionId);
  return purchaseId;
};

const createPurchase = async (purchase: ConfirmedPurchase): Promise<string> => {
  const purchases = await dataModel('releasePurchase');
  try {
    const created = await purchases.create({
      userId: purchase.userId,
      releaseId: purchase.releaseId,
      amountPaid: purchase.amountTotal,
      currency: purchase.currency,
      stripePaymentIntentId: purchase.paymentIntentId,
      stripeSessionId: purchase.sessionId,
      confirmationEmailSentAt: null,
      refundedAt: null,
    });
    return String(created._id);
  } catch (error) {
    const raced = isDuplicate(error) ? await racedPurchaseId(purchase) : null;
    if (!raced) throw error;
    return raced;
  }
};

/**
 * Store a purchase, or find the one already stored: by its payment when Stripe
 * repeats the event, else by its buyer and release when they buy it again.
 * Answers the purchase's id.
 */
export const storePurchase = async (purchase: ConfirmedPurchase): Promise<string> =>
  (await purchaseIdBy({ stripePaymentIntentId: purchase.paymentIntentId })) ??
  (await heldPurchaseId(purchase)) ??
  (await createPurchase(purchase));

/**
 * Mark the confirmation email as sent, before it is: of two deliveries at
 * once, only one is answered `true` and sends it.
 */
export const claimConfirmationEmail = async (purchaseId: string): Promise<boolean> => {
  const purchases = await dataModel('releasePurchase');
  const { modifiedCount } = await purchases.updateOne(
    { _id: purchaseId, confirmationEmailSentAt: null },
    { $set: { confirmationEmailSentAt: new Date() } }
  );
  return modifiedCount > 0;
};

/** Mark the confirmation email as not sent, so a retry sends it. */
export const releaseConfirmationEmail = async (purchaseId: string): Promise<void> => {
  const purchases = await dataModel('releasePurchase');
  await purchases.updateOne({ _id: purchaseId }, { $set: { confirmationEmailSentAt: null } });
};

/** Mark the purchase of a payment refunded. Answers whether there was one that was not yet. */
export const markRefunded = async (paymentIntentId: string): Promise<boolean> => {
  const purchases = await dataModel('releasePurchase');
  const { modifiedCount } = await purchases.updateOne(
    { stripePaymentIntentId: paymentIntentId, refundedAt: null },
    { $set: { refundedAt: new Date() } }
  );
  return modifiedCount > 0;
};

/** A release's title, for the email. */
export const releaseTitleOf = async (releaseId: string): Promise<string> => {
  const releases = await dataModel('release');
  const release = await releases.findOne({ _id: releaseId }, { title: 1 }).lean();
  return release?.title ?? 'Unknown Release';
};
