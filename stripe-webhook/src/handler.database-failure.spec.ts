/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import mongoose from 'mongoose';

import { lambdaHandler } from './handler.js';

import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type * as MongooseLibrary from 'mongoose';

// Stripe sends an event again only when it is answered an error, so a purchase
// that could not be stored must never be answered 200. Everything from the
// request down to the connection is real here.

const { constructEvent, retrieve } = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  retrieve: vi.fn(),
}));
vi.mock('./lib/secrets.js', () => ({
  initSecrets: vi.fn(),
  getSecrets: () => ({ stripeWebhookSecret: 'whsec_test', webhookIpRanges: '', databaseUrl: 'x' }),
}));
vi.mock('./lib/stripe.js', () => ({
  getStripe: () => ({ webhooks: { constructEvent }, checkout: { sessions: { retrieve } } }),
}));
vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof MongooseLibrary>();
  return {
    ...actual,
    default: Object.assign(Object.create(actual.default), { createConnection: vi.fn() }),
  };
});

const SESSION = {
  id: 'cs_1',
  mode: 'payment',
  metadata: { type: 'release_purchase', releaseId: 'a1b2c3d4e5f6a1b2c3d4e5f6' },
  customer_details: { email: 'guest@example.com' },
  payment_intent: 'pi_1',
};
const EVENTS = [
  ['checkout.session.completed', SESSION],
  ['charge.refunded', { id: 'ch_1', payment_intent: 'pi_1' }],
] as const;

// Safe: the handler reads only these fields of a request.
const REQUEST = {
  headers: { 'stripe-signature': 'v1=abc' },
  body: '{}',
} as unknown as APIGatewayProxyEventV2;

/** Make every connection opened from here on end this way. */
const databaseAnswers = (connection: object): void => {
  // Safe: the webhook calls only the methods given.
  vi.mocked(mongoose.createConnection).mockReturnValue(
    connection as unknown as MongooseLibrary.Connection
  );
};

beforeEach(() => {
  vi.stubEnv('SKIP_STRIPE_IP_CHECK', 'true');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  retrieve.mockResolvedValue(SESSION);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('lambdaHandler, when the database fails', () => {
  it.each(EVENTS)('answers %s an error when it cannot connect', async (type, object) => {
    constructEvent.mockReturnValueOnce({ id: 'evt_1', type, data: { object } });
    databaseAnswers({
      model: vi.fn(),
      openUri: async () => Promise.reject(new Error('unreachable')),
    });

    expect(await lambdaHandler(REQUEST)).toMatchObject({ statusCode: 500 });
  });

  it.each(EVENTS)('answers %s an error when a query fails', async (type, object) => {
    constructEvent.mockReturnValueOnce({ id: 'evt_1', type, data: { object } });
    const failing = async (): Promise<never> => Promise.reject(new Error('connection lost'));
    const connection = {
      model: () => ({ findOne: () => ({ lean: failing }), updateOne: failing, create: failing }),
      openUri: async (): Promise<object> => connection,
    };
    databaseAnswers(connection);

    expect(await lambdaHandler(REQUEST)).toMatchObject({ statusCode: 500 });
  });
});
