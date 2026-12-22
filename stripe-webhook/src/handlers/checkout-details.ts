/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { z } from 'zod';

import type Stripe from 'stripe';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** Zod schema for validating webhook metadata on release purchases. */
const releaseMetadataSchema = z.object({
  releaseId: z.string().regex(OBJECT_ID, 'Invalid releaseId format'),
  userId: z.string().regex(OBJECT_ID, 'Invalid userId format').optional(),
  type: z.literal('release_purchase'),
});

/** What a completed checkout says of the purchase. */
export interface CheckoutDetails {
  sessionId: string;
  releaseId: string;
  /** The member who was signed in; a guest has none. */
  metadataUserId: string | undefined;
  customerEmail: string | null;
  paymentIntentId: string;
  amountTotal: number;
  currency: string;
}

/**
 * The buyer's email — check both the raw event session and the retrieved
 * session because embedded checkout (ui_mode: 'elements') may not populate
 * customer_details on the retrieved session.
 */
const customerEmailOf = (
  retrieved: Stripe.Checkout.Session,
  session: Stripe.Checkout.Session
): string | null =>
  retrieved.customer_details?.email ??
  retrieved.customer_email ??
  session.customer_details?.email ??
  session.customer_email ??
  null;

const paymentIntentIdOf = ({ payment_intent }: Stripe.Checkout.Session): string | undefined =>
  typeof payment_intent === 'string' ? payment_intent : payment_intent?.id;

/**
 * Read the purchase off a completed checkout, its metadata validated before
 * any query uses it.
 *
 * @param retrieved - The session as Stripe holds it: the event's own copy may
 * lack its payment.
 * @returns The details, or `null` (after logging) when some are missing.
 */
export const readCheckout = (
  retrieved: Stripe.Checkout.Session,
  session: Stripe.Checkout.Session
): CheckoutDetails | null => {
  const metadata = releaseMetadataSchema.safeParse(retrieved.metadata);
  if (!metadata.success) {
    console.error('release_purchase webhook has invalid metadata', {
      sessionId: retrieved.id,
      metadata: retrieved.metadata,
      errors: metadata.error.issues,
    });
    return null;
  }
  const { releaseId, userId } = metadata.data;
  const paymentIntentId = paymentIntentIdOf(retrieved);
  if (!paymentIntentId) {
    console.error('release_purchase webhook has no payment', {
      sessionId: retrieved.id,
      releaseId,
    });
    return null;
  }
  return {
    sessionId: retrieved.id,
    releaseId,
    metadataUserId: userId,
    customerEmail: customerEmailOf(retrieved, session),
    paymentIntentId,
    amountTotal: retrieved.amount_total ?? 0,
    currency: retrieved.currency ?? 'usd',
  };
};
