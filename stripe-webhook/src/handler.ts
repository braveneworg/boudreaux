/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import * as ipaddr from 'ipaddr.js';

import { handleChargeRefunded } from './handlers/charge-refunded.js';
import { handleCheckoutSessionCompleted } from './handlers/checkout-session-completed.js';
import { initSecrets, getSecrets, type ResolvedSecrets } from './lib/secrets.js';
import { getStripe } from './lib/stripe.js';
import { isWebhookPaused } from './lib/webhook-pause.js';

import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import type Stripe from 'stripe';

const parseStripeWebhookIpRanges = (raw: string): string[] => {
  return raw
    .split(',')
    .map((range) => range.trim())
    .filter(Boolean);
};

const shouldSkipStripeIpCheck = (): boolean => {
  return process.env.SKIP_STRIPE_IP_CHECK === 'true';
};

const getSourceIp = (event: APIGatewayProxyEventV2): string | undefined => {
  return event.requestContext.http.sourceIp?.trim() || undefined;
};

const isIpAllowed = (sourceIp: string, allowedRanges: string[]): boolean => {
  if (!ipaddr.isValid(sourceIp)) {
    return false;
  }

  const parsedSourceIp = ipaddr.parse(sourceIp);

  return allowedRanges.some((range) => {
    if (range.includes('/')) {
      try {
        const [parsedRange, prefixLength] = ipaddr.parseCIDR(range);
        return (
          parsedSourceIp.kind() === parsedRange.kind() &&
          parsedSourceIp.match([parsedRange, prefixLength])
        );
      } catch {
        console.warn(`Ignoring invalid STRIPE_WEBHOOK_IP_RANGES entry: ${range}`);
        return false;
      }
    }

    if (!ipaddr.isValid(range)) {
      console.warn(`Ignoring invalid STRIPE_WEBHOOK_IP_RANGES entry: ${range}`);
      return false;
    }

    const parsedAllowedIp = ipaddr.parse(range);
    return (
      parsedSourceIp.kind() === parsedAllowedIp.kind() &&
      parsedSourceIp.toNormalizedString() === parsedAllowedIp.toNormalizedString()
    );
  });
};

/**
 * Enforce the Stripe webhook source-IP allowlist. Returns an HTTP rejection
 * result when the request must be denied, or `null` when it may proceed
 * (either because the check is skipped or the source IP is allowlisted).
 */
const enforceStripeIpAllowlist = (
  event: APIGatewayProxyEventV2,
  webhookIpRanges: string
): APIGatewayProxyResultV2 | null => {
  if (shouldSkipStripeIpCheck()) {
    return null;
  }

  const sourceIp = getSourceIp(event);
  const allowedRanges = parseStripeWebhookIpRanges(webhookIpRanges);

  if (!sourceIp) {
    console.warn('Rejecting Stripe webhook request with missing source IP');
    return { statusCode: 403, body: 'Forbidden' };
  }

  if (allowedRanges.length === 0) {
    console.error('Stripe webhook IP allowlist is empty');
    return { statusCode: 500, body: 'Stripe webhook IP allowlist is not configured' };
  }

  if (!isIpAllowed(sourceIp, allowedRanges)) {
    console.warn(`Rejecting Stripe webhook request from non-allowlisted IP: ${sourceIp}`);
    return { statusCode: 403, body: 'Forbidden' };
  }

  return null;
};

/**
 * Where a handler's pause and secrets come from: SSM for the Lambda, the
 * environment for the local runner (`src/local-runner/`).
 */
export interface WebhookConfig {
  /** Whether deliveries are paused. Rejects when that cannot be read. */
  isPaused: () => Promise<boolean>;
  /**
   * Reads the secrets and keeps them where `getSecrets` finds them, for the
   * Stripe client and the database. Rejects when one is missing.
   */
  loadSecrets: () => Promise<ResolvedSecrets>;
}

/** Decode the raw webhook body for signature verification (never JSON.parse it). */
const getRawWebhookBody = (event: APIGatewayProxyEventV2): Buffer | string =>
  event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64') : (event.body ?? '');

/**
 * Answers 503 while deliveries are paused, so Stripe delivers each again
 * later (it retries for up to three days), and 500 when the pause cannot be
 * read. Returns `null` when the delivery may proceed.
 */
const rejectWhilePaused = async (
  isPaused: WebhookConfig['isPaused']
): Promise<APIGatewayProxyResultV2 | null> => {
  try {
    if (!(await isPaused())) {
      return null;
    }
  } catch (err) {
    console.error('Failed to read whether the Stripe webhook is paused:', err);
    return { statusCode: 500, body: 'Internal server error' };
  }
  console.info('Stripe webhook is paused; Stripe will deliver this event again');
  return { statusCode: 503, body: 'Paused for maintenance' };
};

const handleDelivery = async (
  event: APIGatewayProxyEventV2,
  { isPaused, loadSecrets }: WebhookConfig
): Promise<APIGatewayProxyResultV2> => {
  // Cheap early rejection — no secrets fetch needed.
  const signature = event.headers['stripe-signature'];
  if (!signature) {
    return { statusCode: 400, body: 'Missing stripe-signature header' };
  }

  // Before anything is read or written: the database may be mid-change.
  const paused = await rejectWhilePaused(isPaused);
  if (paused) {
    return paused;
  }

  let stripeWebhookSecret: string;
  let webhookIpRanges: string;
  try {
    ({ stripeWebhookSecret, webhookIpRanges } = await loadSecrets());
  } catch (err) {
    console.error('Failed to initialize Stripe webhook secrets:', err);
    return { statusCode: 500, body: 'Internal server error' };
  }

  const ipRejection = enforceStripeIpAllowlist(event, webhookIpRanges);
  if (ipRejection) {
    return ipRejection;
  }

  const rawBody = getRawWebhookBody(event);

  // Do NOT JSON.parse event.body before passing to constructEvent
  let stripeEvent: Stripe.Event;
  try {
    stripeEvent = getStripe().webhooks.constructEvent(rawBody, signature, stripeWebhookSecret);
  } catch (err) {
    console.error('Stripe signature verification failed:', err);
    return { statusCode: 400, body: 'Webhook signature verification failed' };
  }

  try {
    await handleStripeEvent(stripeEvent);
  } catch (err) {
    console.error(`Unhandled error processing ${stripeEvent.type}:`, err);
    return { statusCode: 500, body: 'Internal server error' };
  }

  return { statusCode: 200, body: JSON.stringify({ received: true }) };
};

/**
 * The handler of a delivery, built with the config it reads its pause and
 * its secrets from. Every check and both event handlers are the same whatever
 * the config: the Lambda's and the local runner's differ in nothing else.
 */
export const webhookHandler =
  (config: WebhookConfig) =>
  (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> =>
    handleDelivery(event, config);

/** The Lambda's handler: its pause and its secrets are read from SSM. */
export const lambdaHandler = webhookHandler({
  isPaused: () => isWebhookPaused(),
  loadSecrets: async () => {
    await initSecrets();
    return getSecrets();
  },
});

const handleStripeEvent = async (event: Stripe.Event): Promise<void> => {
  console.info(`Processing Stripe event: ${event.type} [${event.id}]`);

  switch (event.type) {
    case 'checkout.session.completed': {
      await handleCheckoutSessionCompleted(event.data.object as Stripe.Checkout.Session);
      break;
    }
    case 'charge.refunded': {
      await handleChargeRefunded(event.data.object as Stripe.Charge);
      break;
    }
    default:
      console.warn(`Unhandled event type: ${event.type}`);
  }
};
