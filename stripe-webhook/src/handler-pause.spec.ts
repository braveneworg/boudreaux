/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { lambdaHandler } from './handler.js';
import { initSecrets, getSecrets } from './lib/secrets.js';
import { isWebhookPaused } from './lib/webhook-pause.js';

import type { APIGatewayProxyEventV2 } from 'aws-lambda';

const { constructEvent, handleCheckoutSessionCompleted } = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  handleCheckoutSessionCompleted: vi.fn(),
}));

vi.mock('./lib/webhook-pause.js', () => ({ isWebhookPaused: vi.fn() }));
vi.mock('./lib/secrets.js', () => ({ initSecrets: vi.fn(), getSecrets: vi.fn() }));
vi.mock('./lib/stripe.js', () => ({
  getStripe: () => ({ webhooks: { constructEvent } }),
}));
vi.mock('./handlers/checkout-session-completed.js', () => ({ handleCheckoutSessionCompleted }));
vi.mock('./handlers/charge-refunded.js', () => ({ handleChargeRefunded: vi.fn() }));

const SECRETS = {
  stripeSecretKey: 'sk_test_fake',
  stripeWebhookSecret: 'whsec_test',
  databaseUrl: 'mongodb://localhost:27017/test',
  webhookIpRanges: '',
};

// Safe: the handler reads only the signature header, the body and the source IP.
const delivery = {
  headers: { 'stripe-signature': 'v1=abc123' },
  body: '{}',
  isBase64Encoded: false,
  requestContext: { http: { sourceIp: '3.18.12.63' } },
} as unknown as APIGatewayProxyEventV2;

describe('lambdaHandler while the webhook is paused', () => {
  beforeEach(() => {
    process.env.SKIP_STRIPE_IP_CHECK = 'true';
    vi.mocked(initSecrets).mockResolvedValue(SECRETS);
    vi.mocked(getSecrets).mockReturnValue(SECRETS);
    constructEvent.mockReturnValue({
      id: 'evt_test',
      type: 'checkout.session.completed',
      data: { object: {} },
    });
  });

  afterEach(() => {
    delete process.env.SKIP_STRIPE_IP_CHECK;
  });

  it('answers 503, so Stripe delivers the event again later', async () => {
    vi.mocked(isWebhookPaused).mockResolvedValueOnce(true);

    await expect(lambdaHandler(delivery)).resolves.toMatchObject({ statusCode: 503 });
  });

  it('reads no secret and handles no event', async () => {
    vi.mocked(isWebhookPaused).mockResolvedValueOnce(true);

    await lambdaHandler(delivery);

    expect([vi.mocked(initSecrets).mock.calls, handleCheckoutSessionCompleted.mock.calls]).toEqual([
      [],
      [],
    ]);
  });

  it('handles the event when the webhook is not paused', async () => {
    vi.mocked(isWebhookPaused).mockResolvedValueOnce(false);

    await expect(lambdaHandler(delivery)).resolves.toMatchObject({ statusCode: 200 });
  });

  it('answers 500 when the pause cannot be read, so Stripe tries again', async () => {
    vi.mocked(isWebhookPaused).mockRejectedValueOnce(new Error('AccessDenied'));

    await expect(lambdaHandler(delivery)).resolves.toMatchObject({ statusCode: 500 });
  });
});
