/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import Stripe from 'stripe';

import { deleteRows, findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import type { Server } from 'node:http';

// Contract: the local runner of the Stripe webhook Lambda (ADR-0038), asked
// over HTTP as `stripe listen` asks it, on a real MongoDB. It serves the
// Lambda's own handler, so the signature check, the pause check and both
// event handlers here are the ones production runs. It lives here because the
// Lambda is a project of its own with no database to test against. Stripe's
// API and SES are stand-ins, and nothing reads SSM. Runs only under
// `pnpm run test:db`.

const { retrieveSession, retrievePayment, send, readSsm } = vi.hoisted(() => ({
  retrieveSession: vi.fn(),
  retrievePayment: vi.fn(),
  send: vi.fn(),
  readSsm: vi.fn(),
}));
vi.mock('../../stripe-webhook/src/lib/stripe.js', async () => {
  const { default: StripeClient } = await import('stripe');
  // The library's own signature check. Nothing here calls Stripe.
  const { webhooks } = new StripeClient('sk_test_fake');
  return {
    getStripe: () => ({
      webhooks,
      checkout: { sessions: { retrieve: retrieveSession } },
      paymentIntents: { retrieve: retrievePayment },
    }),
  };
});
vi.mock('../../stripe-webhook/src/email/ses-client.js', () => ({ sesClient: { send } }));
// The Lambda's two reads of SSM: whether it is paused, and its secrets.
vi.mock('../../stripe-webhook/src/lib/webhook-pause.js', () => ({ isWebhookPaused: readSsm }));
vi.mock('../../stripe-webhook/src/lib/secrets.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  initSecrets: readSsm,
}));

/** The runner. The Lambda has its own packages, so its types are not in reach here. */
interface Runner {
  startRunner: (env: Record<string, string | undefined>, port: number) => Promise<Server>;
}
const { startRunner } = await vi.importActual<Runner>(
  '../../stripe-webhook/src/local-runner/runner.js'
);

const SIGNING_SECRET = 'whsec_test';
const stripe = new Stripe('sk_test_fake');
const prefix = `contract-${randomUUID()}`;
const { seed, removeSeeded } = sampleSeeder(`${prefix}:`);

/** The environment the runner is started in. A case that pauses it sets the name and takes it back. */
const environment: Record<string, string | undefined> = {
  STRIPE_SECRET_KEY: 'sk_test_fake',
  STRIPE_WEBHOOK_SECRET: SIGNING_SECRET,
  DATABASE_URL: process.env.DATABASE_URL,
};
/** The checkouts Stripe holds, by id, and the payments it gave back. */
const sessions = new Map<string, object>();
const refundedPayments = new Set<string>();
let server: Server | undefined;
let url = '';
let releaseId = '';
let userId = '';

const payment = (name: string): string => `pi_${prefix}_${name}`;
const checkout = (name: string): string => `cs_${prefix}_${name}`;

/** Post an event to the runner, signed as Stripe signs it. */
const post = async (
  event: object,
  secret = SIGNING_SECRET
): Promise<{ status: number; body: string }> => {
  const payload = JSON.stringify(event);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) },
    body: payload,
  });
  return { status: response.status, body: await response.text() };
};

/** The event of one completed checkout by the buyer, which Stripe then holds. */
const checkoutCompleted = (name: string, amount = 500): object => {
  const session = {
    id: checkout(name),
    mode: 'payment',
    metadata: { type: 'release_purchase', releaseId, userId },
    customer_details: { email: `${prefix}@example.com` },
    payment_intent: payment(name),
    amount_total: amount,
    currency: 'usd',
  };
  sessions.set(session.id, session);
  return { id: `evt_${name}`, type: 'checkout.session.completed', data: { object: session } };
};

/** The refund event of a payment. */
const chargeRefunded = (name: string): object => {
  refundedPayments.add(payment(name));
  return {
    id: `evt_refund_${name}`,
    type: 'charge.refunded',
    data: { object: { id: `ch_${name}`, payment_intent: payment(name) } },
  };
};

/** The buyer's purchases of the release, as stored. */
const purchases = (): Promise<Array<Record<string, unknown>>> =>
  findRows('releasePurchase', { userId, releaseId }, [
    'stripePaymentIntentId',
    'stripeSessionId',
    'amountPaid',
    'refundedAt',
  ]);

const active = (name: string, amountPaid = 500): Record<string, unknown> => ({
  stripePaymentIntentId: payment(name),
  stripeSessionId: checkout(name),
  amountPaid,
  refundedAt: null,
});

const RECEIVED = { status: 200, body: JSON.stringify({ received: true }) };

beforeAll(async () => {
  server = await startRunner(environment, 0);
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The runner has no port');
  url = `http://127.0.0.1:${address.port}/webhooks/stripe`;
});

beforeEach(async () => {
  vi.stubEnv('EMAIL_FROM', 'shop@example.com');
  send.mockResolvedValue({});
  retrieveSession.mockImplementation(async (id: string) => sessions.get(id));
  retrievePayment.mockImplementation(async (id: string) => ({
    id,
    latest_charge: { amount_refunded: refundedPayments.has(id) ? 500 : 0 },
  }));
  releaseId = await seed('release', { title: `${prefix} ${randomUUID()}` });
  userId = await seed('user', { email: `${prefix}-${randomUUID()}@example.com` });
});

afterAll(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
  await deleteRows('releasePurchase', { stripePaymentIntentId: { startsWith: `pi_${prefix}` } });
  await removeSeeded();
});

describe('the Stripe webhook’s local runner (Docker Mongo contract)', () => {
  it('stores the purchase of a correctly signed checkout event', async () => {
    const answer = await post(checkoutCompleted('paid'));

    expect({ answer, stored: await purchases() }).toEqual({
      answer: RECEIVED,
      stored: [active('paid')],
    });
  });

  it('refuses a wrong signature, and stores nothing', async () => {
    const answer = await post(checkoutCompleted('forged'), 'whsec_other');

    expect({ answer, stored: await purchases() }).toEqual({
      answer: { status: 400, body: 'Webhook signature verification failed' },
      stored: [],
    });
  });

  it('answers 503 while paused, as production does, and stores nothing', async () => {
    environment.STRIPE_WEBHOOK_PAUSED = 'true';
    try {
      const answer = await post(checkoutCompleted('paused'));

      expect({ answer, stored: await purchases() }).toEqual({
        answer: { status: 503, body: 'Paused for maintenance' },
        stored: [],
      });
    } finally {
      delete environment.STRIPE_WEBHOOK_PAUSED;
    }
  });

  it('gives a refunded buyer who pays again their purchase', async () => {
    await post(checkoutCompleted('first'));
    await post(chargeRefunded('first'));

    const answer = await post(checkoutCompleted('again', 900));

    expect({ answer, stored: await purchases() }).toEqual({
      answer: RECEIVED,
      stored: [active('again', 900)],
    });
  });

  it('marks the purchase refunded on a refund event', async () => {
    await post(checkoutCompleted('returned'));

    const answer = await post(chargeRefunded('returned'));

    expect({ answer, stored: await purchases() }).toEqual({
      answer: RECEIVED,
      stored: [{ ...active('returned'), refundedAt: expect.any(Date) }],
    });
  });

  it('confirms a purchase by one email to the buyer, through SES', async () => {
    const answer = await post(checkoutCompleted('mailed'));

    const recipients = send.mock.calls.map(([command]) => command.input.Destination.ToAddresses);
    expect({ answer, recipients }).toEqual({
      answer: RECEIVED,
      recipients: [[`${prefix}@example.com`]],
    });
  });

  it('stores the purchase and sends no email where EMAIL_FROM is not set', async () => {
    vi.stubEnv('EMAIL_FROM', '');

    const answer = await post(checkoutCompleted('unmailed'));

    expect({ answer, stored: await purchases(), emails: send.mock.calls }).toEqual({
      answer: RECEIVED,
      stored: [active('unmailed')],
      emails: [],
    });
  });

  it('reads nothing from SSM', async () => {
    const answer = await post(checkoutCompleted('local'));

    expect({ answer, ssmReads: readSsm.mock.calls }).toEqual({ answer: RECEIVED, ssmReads: [] });
  });
});
