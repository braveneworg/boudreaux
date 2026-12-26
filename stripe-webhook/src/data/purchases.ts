/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { toPartialRow } from '@fakefour/data-models';

import { dataModel, isDuplicate } from '../lib/database.js';

/** A stored purchase's id as the application reads it, by the schema package's reading of a row. */
const idOf = (stored: unknown): string => toPartialRow('releasePurchase', stored, ['id']).id;

/** A payment for a release, as its checkout reports it. */
export interface ReleasePayment {
  userId: string;
  releaseId: string;
  amountTotal: number;
  currency: string;
  paymentIntentId: string;
  sessionId: string;
}

/** The purchase of a release a buyer already has, refunded or not. */
export interface HeldPurchase {
  id: string;
  paymentIntentId: string;
  isRefunded: boolean;
}

/** The id of the purchase stored for a payment, or null when there is none. */
export const purchaseIdOfPayment = async (paymentIntentId: string): Promise<string | null> => {
  const purchases = await dataModel('releasePurchase');
  const found = await purchases
    .findOne({ stripePaymentIntentId: paymentIntentId }, { _id: 1 })
    .lean();
  return found ? idOf(found) : null;
};

/** The buyer's purchase of the release, or null. The database allows one per user and release. */
export const heldPurchaseOf = async ({
  userId,
  releaseId,
}: Pick<ReleasePayment, 'userId' | 'releaseId'>): Promise<HeldPurchase | null> => {
  const purchases = await dataModel('releasePurchase');
  const found = await purchases
    .findOne({ userId, releaseId }, { stripePaymentIntentId: 1, refundedAt: 1 })
    .lean();
  return (
    found && {
      id: idOf(found),
      paymentIntentId: found.stripePaymentIntentId,
      isRefunded: Boolean(found.refundedAt),
    }
  );
};

/** Name the newest checkout on a purchase, so the page that polls for it finds it. */
export const nameSession = async (purchaseId: string, sessionId: string): Promise<void> => {
  const purchases = await dataModel('releasePurchase');
  await purchases.updateOne({ _id: purchaseId }, { $set: { stripeSessionId: sessionId } });
};

/**
 * Give a refunded purchase to a new payment. Naming the payment read before
 * lets only one of two deliveries at once write: a second write would have the
 * confirmation email sent again. Answers whether this one wrote.
 */
export const replacePayment = async (
  refunded: Pick<HeldPurchase, 'id' | 'paymentIntentId'>,
  { amountTotal, currency, paymentIntentId, sessionId }: ReleasePayment
): Promise<boolean> => {
  const purchases = await dataModel('releasePurchase');
  const { modifiedCount } = await purchases.updateOne(
    { _id: refunded.id, stripePaymentIntentId: refunded.paymentIntentId },
    {
      $set: {
        amountPaid: amountTotal,
        currency,
        stripePaymentIntentId: paymentIntentId,
        stripeSessionId: sessionId,
        confirmationEmailSentAt: null,
        refundedAt: null,
        purchasedAt: new Date(),
      },
    }
  );
  return modifiedCount > 0;
};

/**
 * The purchase another delivery of the event stored first, or the active one
 * another checkout did. Null when there is neither.
 */
const racedPurchaseId = async (payment: ReleasePayment): Promise<string | null> => {
  const storedId = await purchaseIdOfPayment(payment.paymentIntentId);
  if (storedId) return storedId;
  const held = await heldPurchaseOf(payment);
  return held && !held.isRefunded ? held.id : null;
};

/**
 * Store the purchase a payment made. Answers its id, or the id of the one
 * stored in between, which is then named after this checkout.
 */
export const createPurchase = async (payment: ReleasePayment): Promise<string> => {
  const purchases = await dataModel('releasePurchase');
  try {
    const created = await purchases.create({
      userId: payment.userId,
      releaseId: payment.releaseId,
      amountPaid: payment.amountTotal,
      currency: payment.currency,
      stripePaymentIntentId: payment.paymentIntentId,
      stripeSessionId: payment.sessionId,
      confirmationEmailSentAt: null,
      refundedAt: null,
    });
    return idOf(created);
  } catch (error) {
    const raced = isDuplicate(error) ? await racedPurchaseId(payment) : null;
    if (!raced) throw error;
    await nameSession(raced, payment.sessionId);
    return raced;
  }
};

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
