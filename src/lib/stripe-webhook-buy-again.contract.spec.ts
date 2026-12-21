/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import {
  deleteRows,
  ensureUniqueIndex,
  findRows,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import type Stripe from 'stripe';

// Contract: a buyer who was refunded pays for the same release again. The
// database allows one purchase per user and release, so the Stripe webhook
// Lambda has to give the refunded one to the new payment. It lives here because
// the Lambda is a project of its own with no database to test against. Stripe
// and SES are stand-ins. Runs only under `pnpm run test:db`.

const { retrieveSession, retrievePayment, send } = vi.hoisted(() => ({
  retrieveSession: vi.fn(),
  retrievePayment: vi.fn(),
  send: vi.fn(),
}));
vi.mock('../../stripe-webhook/src/lib/stripe.js', () => ({
  getStripe: () => ({
    checkout: { sessions: { retrieve: retrieveSession } },
    paymentIntents: { retrieve: retrievePayment },
  }),
}));
vi.mock('../../stripe-webhook/src/email/ses-client.js', () => ({ sesClient: { send } }));

/** The Lambda's two handlers. It has its own packages, so its types are not in reach here. */
interface Handlers {
  handleCheckoutSessionCompleted: (session: Stripe.Checkout.Session) => Promise<void>;
  handleChargeRefunded: (charge: Stripe.Charge) => Promise<void>;
}
const HANDLERS = '../../stripe-webhook/src/handlers';
const { handleCheckoutSessionCompleted } = await vi.importActual<Handlers>(
  `${HANDLERS}/checkout-session-completed.js`
);
const { handleChargeRefunded } = await vi.importActual<Handlers>(`${HANDLERS}/charge-refunded.js`);

const prefix = `contract-${randomUUID()}`;
const { seed, removeSeeded } = sampleSeeder(`${prefix}:`);
const refundedPayments = new Set<string>();
let releaseId = '';
let userId = '';

const payment = (name: string): string => `pi_${prefix}_${name}`;
const checkout = (name: string): string => `cs_${prefix}_${name}`;

/** Deliver the event of one completed checkout by the buyer. */
const pay = async (name: string, amount = 500): Promise<void> => {
  // Safe: the handler reads only these fields of a session.
  const session = {
    id: checkout(name),
    mode: 'payment',
    metadata: { type: 'release_purchase', releaseId, userId },
    customer_details: { email: `${prefix}@example.com` },
    payment_intent: payment(name),
    amount_total: amount,
    currency: 'usd',
  } as unknown as Stripe.Checkout.Session;
  retrieveSession.mockResolvedValueOnce(session);
  await handleCheckoutSessionCompleted(session);
};

/** Deliver the refund event of a payment. */
const refund = async (name: string): Promise<void> => {
  refundedPayments.add(payment(name));
  // Safe: the handler reads only these fields of a charge.
  await handleChargeRefunded({
    id: `ch_${name}`,
    payment_intent: payment(name),
  } as unknown as Stripe.Charge);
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

beforeAll(async () => {
  await ensureUniqueIndex(
    'releasePurchase',
    ['stripePaymentIntentId'],
    'ReleasePurchase_stripePaymentIntentId_key'
  );
  await ensureUniqueIndex(
    'releasePurchase',
    ['userId', 'releaseId'],
    'ReleasePurchase_userId_releaseId_key'
  );
});

beforeEach(async () => {
  vi.stubEnv('EMAIL_FROM', 'shop@example.com');
  send.mockResolvedValue({});
  retrievePayment.mockImplementation(async (id: string) => ({
    id,
    latest_charge: { amount_refunded: refundedPayments.has(id) ? 500 : 0 },
  }));
  releaseId = await seed('release', { title: `${prefix} ${randomUUID()}` });
  userId = await seed('user', { email: `${prefix}-${randomUUID()}@example.com` });
});

afterAll(async () => {
  await deleteRows('releasePurchase', { stripePaymentIntentId: { startsWith: `pi_${prefix}` } });
  await removeSeeded();
});

describe('paying again after a refund (Docker Mongo contract)', () => {
  it('stores the new payment as the active purchase', async () => {
    await pay('first');
    await refund('first');

    await pay('again', 900);

    expect(await purchases()).toEqual([active('again', 900)]);
  });

  it('dates the purchase from the new payment', async () => {
    await pay('dated-first');
    const [before] = await findRows('releasePurchase', { userId }, ['purchasedAt']);
    await refund('dated-first');

    await pay('dated-again');

    const [after] = await findRows('releasePurchase', { userId }, ['purchasedAt']);
    expect(Number(after?.purchasedAt)).toBeGreaterThan(Number(before?.purchasedAt));
  });

  it('confirms the new payment by email, once, however often its event comes', async () => {
    await pay('mailed-first');
    await refund('mailed-first');
    send.mockClear();

    await pay('mailed-again');
    await pay('mailed-again');

    expect(send).toHaveBeenCalledOnce();
  });

  it('is not undone when the refund of the old payment is delivered again', async () => {
    await pay('late-first');
    await refund('late-first');
    await pay('late-again');

    await refund('late-first');

    expect(await purchases()).toEqual([active('late-again')]);
  });

  it('is stored and confirmed once when its event overtakes itself', async () => {
    await pay('raced-first');
    await refund('raced-first');
    send.mockClear();
    const asked = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<{ latest_charge: null }>();
    retrievePayment.mockImplementationOnce(() => {
      asked.resolve();
      return answer.promise;
    });

    const overtaken = pay('raced-again');
    await asked.promise;
    await pay('raced-again');
    answer.resolve({ latest_charge: null });
    await overtaken;

    expect(await purchases()).toEqual([active('raced-again')]);
    expect(send).toHaveBeenCalledOnce();
  });

  it('can be refunded in its turn', async () => {
    await pay('turn-first');
    await refund('turn-first');
    await pay('turn-again');

    await refund('turn-again');

    expect(await purchases()).toEqual([{ ...active('turn-again'), refundedAt: expect.any(Date) }]);
  });
});

describe('an event for a payment that was refunded (Docker Mongo contract)', () => {
  it('does not bring the purchase back when it is delivered again', async () => {
    await pay('resent');
    await refund('resent');

    await pay('resent');

    expect(await purchases()).toEqual([{ ...active('resent'), refundedAt: expect.any(Date) }]);
  });

  it('does not bring back a purchase that a later payment holds', async () => {
    await pay('old');
    await refund('old');
    await pay('new');
    await refund('new');
    send.mockClear();

    await pay('old');

    expect(await purchases()).toEqual([{ ...active('new'), refundedAt: expect.any(Date) }]);
    expect(send).not.toHaveBeenCalled();
  });

  it('does not touch the purchase bought again since', async () => {
    await pay('stale');
    await refund('stale');
    await pay('current');
    send.mockClear();

    await pay('stale');

    expect(await purchases()).toEqual([active('current')]);
    expect(send).not.toHaveBeenCalled();
  });

  it('does not buy again when the refund came first', async () => {
    await pay('early-first');
    await refund('early-first');
    await refund('early-again');

    await pay('early-again');

    expect(await purchases()).toEqual([{ ...active('early-first'), refundedAt: expect.any(Date) }]);
  });
});
