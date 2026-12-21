/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import {
  countRows,
  deleteRows,
  ensureUniqueIndex,
  findRowIds,
  findRows,
  readDocuments,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import type Stripe from 'stripe';

// Contract: what the Stripe webhook Lambda stores for each event, on a real
// MongoDB. It lives here because the Lambda is a project of its own with no
// database to test against. Stripe and SES are stand-ins. Runs only under
// `pnpm run test:db`.

const { retrieve, send } = vi.hoisted(() => ({ retrieve: vi.fn(), send: vi.fn() }));
vi.mock('../../stripe-webhook/src/lib/stripe.js', () => ({
  getStripe: () => ({ checkout: { sessions: { retrieve } } }),
}));
vi.mock('../../stripe-webhook/src/lib/secrets.js', () => ({
  getSecrets: () => ({ databaseUrl: process.env.DATABASE_URL }),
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
const emailOf = (name: string): string => `${prefix}-${name}@example.com`;
let releaseId = '';
let otherReleaseId = '';
let memberId = '';

interface Purchase {
  payment: string;
  session?: string;
  release?: string;
  email?: string;
  userId?: string;
}

/** What Stripe answers for one completed checkout. */
const checkoutOf = ({ payment, session = payment, release = releaseId, email, userId }: Purchase) =>
  // Safe: the handlers read only these fields of a session.
  ({
    id: `cs_${prefix}_${session}`,
    mode: 'payment',
    metadata: { type: 'release_purchase', releaseId: release, ...(userId ? { userId } : {}) },
    customer_details: email ? { email } : null,
    payment_intent: `pi_${prefix}_${payment}`,
    amount_total: 750,
    currency: 'usd',
  }) as unknown as Stripe.Checkout.Session;

/** Deliver the event of one completed checkout. */
const deliver = async (purchase: Purchase): Promise<void> => {
  const session = checkoutOf(purchase);
  retrieve.mockResolvedValueOnce(session);
  await handleCheckoutSessionCompleted(session);
};

const refund = async (payment: string): Promise<void> => {
  // Safe: the handler reads only these fields of a charge.
  await handleChargeRefunded({
    id: `ch_${payment}`,
    payment_intent: `pi_${prefix}_${payment}`,
  } as unknown as Stripe.Charge);
};

const paidBy = (payment: string) => ({ stripePaymentIntentId: `pi_${prefix}_${payment}` });

beforeAll(async () => {
  await ensureUniqueIndex('user', ['email'], 'User_email_key');
  await ensureUniqueIndex(
    'releasePurchase',
    ['stripePaymentIntentId'],
    'ReleasePurchase_stripePaymentIntentId_key'
  );
  releaseId = await seed('release', { title: `${prefix} Album` });
  otherReleaseId = await seed('release', { title: `${prefix} Other` });
  memberId = await seed('user', { email: emailOf('member') });
});

beforeEach(() => {
  vi.stubEnv('EMAIL_FROM', 'shop@example.com');
  send.mockResolvedValue({});
});

afterAll(async () => {
  await deleteRows('releasePurchase', { stripePaymentIntentId: { startsWith: `pi_${prefix}` } });
  await deleteRows('user', { email: { startsWith: prefix } });
  await removeSeeded();
});

describe('checkout.session.completed (Docker Mongo contract)', () => {
  it('stores the purchase of a member', async () => {
    await deliver({ payment: 'member', userId: memberId });

    const [stored] = await readDocuments('releasePurchase', paidBy('member'));
    expect(stored).toEqual({
      _id: expect.objectContaining({ _bsontype: 'ObjectId' }),
      userId: expect.objectContaining({ _bsontype: 'ObjectId' }),
      releaseId: expect.objectContaining({ _bsontype: 'ObjectId' }),
      amountPaid: expect.objectContaining({ _bsontype: 'Long' }),
      currency: 'usd',
      stripePaymentIntentId: `pi_${prefix}_member`,
      stripeSessionId: `cs_${prefix}_member`,
      confirmationEmailSentAt: expect.any(Date),
      refundedAt: null,
      purchasedAt: expect.any(Date),
    });
    expect([String(stored?.userId), String(stored?.releaseId), String(stored?.amountPaid)]).toEqual(
      [memberId, releaseId, '750']
    );
  });

  it('makes a user for a guest, under the email Stripe confirmed', async () => {
    await deliver({ payment: 'guest', email: emailOf('guest') });

    const [guest] = await readDocuments('user', { email: emailOf('guest') });
    expect(guest).toEqual({
      _id: expect.objectContaining({ _bsontype: 'ObjectId' }),
      email: emailOf('guest'),
      emailVerified: true,
      username: expect.stringMatching(/\w+/),
      termsAndConditions: false,
      role: 'user',
      banned: false,
      allowSmsNotifications: false,
      allowEmailNotifications: false,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(await findRows('releasePurchase', paidBy('guest'), ['userId'])).toEqual([
      { userId: String(guest?._id) },
    ]);
  });

  it('gives a guest who has an account the purchase there', async () => {
    await deliver({ payment: 'returning', email: emailOf('member'), release: otherReleaseId });

    expect(await findRows('releasePurchase', paidBy('returning'), ['userId'])).toEqual([
      { userId: memberId },
    ]);
  });

  it('creates one purchase, and sends one email, when the event is repeated', async () => {
    const purchase = { payment: 'repeated', email: emailOf('repeated') };

    await deliver(purchase);
    await deliver(purchase);

    expect(await countRows('releasePurchase', paidBy('repeated'))).toBe(1);
    expect(await countRows('user', { email: emailOf('repeated') })).toBe(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it('creates one user and one purchase from two deliveries at once', async () => {
    const purchase = { payment: 'at-once', email: emailOf('at-once') };

    await Promise.all([deliver(purchase), deliver(purchase)]);

    expect(await countRows('user', { email: emailOf('at-once') })).toBe(1);
    expect(await countRows('releasePurchase', paidBy('at-once'))).toBe(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it('points the purchase already held at a second checkout of the release', async () => {
    await deliver({ payment: 'first', email: emailOf('again') });
    await deliver({ payment: 'second', email: emailOf('again') });

    expect(await findRows('releasePurchase', paidBy('first'), ['stripeSessionId'])).toEqual([
      { stripeSessionId: `cs_${prefix}_second` },
    ]);
    expect(await countRows('releasePurchase', paidBy('second'))).toBe(0);
  });

  it('keeps the newest checkout on a purchase when an older event is repeated', async () => {
    const first = { payment: 'older', email: emailOf('newest') };
    await deliver(first);
    await deliver({ payment: 'newer', email: emailOf('newest') });

    await deliver(first);

    expect(await findRows('releasePurchase', paidBy('older'), ['stripeSessionId'])).toEqual([
      { stripeSessionId: `cs_${prefix}_newer` },
    ]);
  });

  it('leaves the email to be sent by the retry when SES refuses it', async () => {
    const purchase = { payment: 'ses-down', email: emailOf('ses-down') };
    send.mockRejectedValueOnce(new Error('SES down'));

    await deliver(purchase);
    const unsent = await findRows('releasePurchase', paidBy('ses-down'), [
      'confirmationEmailSentAt',
    ]);
    await deliver(purchase);

    expect(unsent).toEqual([{ confirmationEmailSentAt: null }]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('charge.refunded (Docker Mongo contract)', () => {
  it('marks the purchase refunded, once', async () => {
    await deliver({ payment: 'refunded', email: emailOf('refunded') });

    await refund('refunded');
    const [first] = await findRows('releasePurchase', paidBy('refunded'), ['refundedAt']);
    await refund('refunded');

    expect(first?.refundedAt).toBeInstanceOf(Date);
    expect(await findRows('releasePurchase', paidBy('refunded'), ['refundedAt'])).toEqual([first]);
  });

  it('changes nothing for a payment it never saw', async () => {
    const ids = await findRowIds('releasePurchase', { userId: memberId, refundedAt: null });

    await refund('unknown');

    expect(await findRowIds('releasePurchase', { userId: memberId, refundedAt: null })).toEqual(
      ids
    );
  });
});
