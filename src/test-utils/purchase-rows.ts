/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Ids and a stamp for the purchase specs, written as stored text. */
export const PURCHASE_ID = '507f1f77bcf86cd799439011';
export const USER_ID = '507f1f77bcf86cd799439012';
export const RELEASE_ID = '507f1f77bcf86cd799439013';
export const NOW = new Date('2026-03-01T00:00:00.000Z');

/** A purchase document as `lean()` reads it. */
export const storedPurchase = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: PURCHASE_ID,
  userId: USER_ID,
  releaseId: RELEASE_ID,
  amountPaid: 500,
  currency: 'usd',
  stripePaymentIntentId: 'pi_1',
  stripeSessionId: 'cs_1',
  confirmationEmailSentAt: null,
  refundedAt: null,
  purchasedAt: NOW,
  ...fields,
});

/** The purchase row `storedPurchase` reads as. */
export const purchaseRow = (fields: Record<string, unknown> = {}): Record<string, unknown> => {
  const { _id, ...rest } = storedPurchase(fields);
  return { id: _id, ...rest };
};
