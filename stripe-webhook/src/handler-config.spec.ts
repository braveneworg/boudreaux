/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { webhookHandler, type WebhookConfig } from './handler.js';
import { getSecrets, initSecrets } from './lib/secrets.js';
import { isWebhookPaused } from './lib/webhook-pause.js';

import type { APIGatewayProxyEventV2 } from 'aws-lambda';

// The handler takes its pause and its secrets from the config it is built
// with. The Lambda's reads SSM (`handler.spec.ts`, `handler-pause.spec.ts`);
// these cases build one with a config of their own, as the local runner does.

const { constructEvent } = vi.hoisted(() => ({ constructEvent: vi.fn() }));

vi.mock('./lib/webhook-pause.js', () => ({ isWebhookPaused: vi.fn() }));
vi.mock('./lib/secrets.js', () => ({ initSecrets: vi.fn(), getSecrets: vi.fn() }));
vi.mock('./lib/stripe.js', () => ({
  getStripe: () => ({ webhooks: { constructEvent } }),
}));
vi.mock('./handlers/checkout-session-completed.js', () => ({
  handleCheckoutSessionCompleted: vi.fn(),
}));
vi.mock('./handlers/charge-refunded.js', () => ({ handleChargeRefunded: vi.fn() }));

const SECRETS = {
  stripeSecretKey: 'sk_test_fake',
  stripeWebhookSecret: 'whsec_given',
  databaseUrl: 'mongodb://localhost:27017/test',
  webhookIpRanges: '127.0.0.1',
};

const deliveryFrom = (sourceIp: string): APIGatewayProxyEventV2 =>
  // Safe: the handler reads only the signature header, the body and the source IP.
  ({
    headers: { 'stripe-signature': 'v1=abc123' },
    body: '{}',
    isBase64Encoded: false,
    requestContext: { http: { sourceIp } },
  }) as unknown as APIGatewayProxyEventV2;

const configWith = (overrides: Partial<WebhookConfig> = {}): WebhookConfig => ({
  isPaused: async () => false,
  loadSecrets: async () => SECRETS,
  ...overrides,
});

const allowing = (webhookIpRanges: string): WebhookConfig =>
  configWith({ loadSecrets: async () => ({ ...SECRETS, webhookIpRanges }) });

describe('webhookHandler, built with a config of its own', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    constructEvent.mockReturnValue({
      id: 'evt_test',
      type: 'charge.refunded',
      data: { object: {} },
    });
  });

  it('checks the signature with the secret its config gives', async () => {
    await webhookHandler(configWith())(deliveryFrom('127.0.0.1'));

    expect(constructEvent.mock.calls).toEqual([['{}', 'v1=abc123', 'whsec_given']]);
  });

  it('answers 503 while its config says deliveries are paused', async () => {
    const handler = webhookHandler(configWith({ isPaused: async () => true }));

    await expect(handler(deliveryFrom('127.0.0.1'))).resolves.toEqual({
      statusCode: 503,
      body: 'Paused for maintenance',
    });
  });

  it('answers 500 when its config cannot say whether deliveries are paused', async () => {
    const handler = webhookHandler(
      configWith({ isPaused: () => Promise.reject(new Error('unreadable')) })
    );

    await expect(handler(deliveryFrom('127.0.0.1'))).resolves.toEqual({
      statusCode: 500,
      body: 'Internal server error',
    });
  });

  it('answers 500 when its config cannot give the secrets', async () => {
    const handler = webhookHandler(
      configWith({ loadSecrets: () => Promise.reject(new Error('Missing environment variable')) })
    );

    await expect(handler(deliveryFrom('127.0.0.1'))).resolves.toEqual({
      statusCode: 500,
      body: 'Internal server error',
    });
  });

  it('refuses an address the allowlist of its config leaves out', async () => {
    await expect(webhookHandler(configWith())(deliveryFrom('10.0.0.9'))).resolves.toEqual({
      statusCode: 403,
      body: 'Forbidden',
    });
  });

  // `handler.spec.ts` stubs the library that matches addresses. These cases
  // run the real one, so they hold what a range of the allowlist admits.
  it.each([
    ['an address inside a range', '192.168.1.0/24', '192.168.1.77', 200],
    ['an address outside a range', '192.168.1.0/24', '192.168.2.1', 403],
    ['any address where a range is /0', '0.0.0.0/0', '8.8.8.8', 200],
    ['the one address of an entry with no prefix', '192.168.1.5', '192.168.1.5', 200],
    ['another address than an entry with no prefix', '192.168.1.5', '192.168.1.6', 403],
    ['an address in the second of two ranges', '10.0.0.0/8, 192.168.1.0/24', '192.168.1.77', 200],
    ['an address under a prefix longer than 32', '192.168.1.0/33', '192.168.1.0', 403],
    ['an address under a negative prefix', '192.168.1.0/-1', '192.168.1.0', 403],
    ['an address under a prefix that is no whole number', '192.168.1.0/32.5', '192.168.1.0', 403],
    ['an IPv6 address against an IPv4 range', '0.0.0.0/0', '::1', 403],
  ])('answers %s (allowlist %j, from %s) with %i', async (_name, ranges, sourceIp, statusCode) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const answer = await webhookHandler(allowing(ranges))(deliveryFrom(sourceIp));

    expect(answer).toMatchObject({ statusCode });
  });

  it('reads nothing from SSM', async () => {
    const answer = await webhookHandler(configWith())(deliveryFrom('127.0.0.1'));

    expect({
      answer,
      ssmReads: [
        vi.mocked(isWebhookPaused).mock.calls,
        vi.mocked(initSecrets).mock.calls,
        vi.mocked(getSecrets).mock.calls,
      ],
    }).toEqual({
      answer: { statusCode: 200, body: JSON.stringify({ received: true }) },
      ssmReads: [[], [], []],
    });
  });
});
