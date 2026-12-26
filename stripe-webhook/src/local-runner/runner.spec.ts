/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { RUNNER_HOST, startRunner } from './runner.js';

import type { Server } from 'node:http';

// How the runner starts. What it does with a delivery is asserted on a real
// MongoDB, in the app's `src/lib/stripe-webhook-runner.contract.spec.ts`.

vi.mock('@aws-sdk/client-ssm', () => ({
  GetParameterCommand: class {},
  ParameterNotFound: class {},
  SSMClient: class {},
}));

const ENVIRONMENT = {
  STRIPE_SECRET_KEY: 'sk_test_fake',
  STRIPE_WEBHOOK_SECRET: 'whsec_test',
  DATABASE_URL: 'mongodb://localhost:27018/made-up',
};

let server: Server | undefined;

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
  server = undefined;
});

describe('startRunner', () => {
  it('listens on this machine alone', async () => {
    server = await startRunner(ENVIRONMENT, 0);

    expect(server.address()).toMatchObject({ address: RUNNER_HOST, family: 'IPv4' });
  });

  it('names 127.0.0.1 as this machine', () => {
    expect(RUNNER_HOST).toBe('127.0.0.1');
  });

  it('refuses to start, by the name alone, where a secret is not set', async () => {
    await expect(startRunner({ ...ENVIRONMENT, DATABASE_URL: undefined }, 0)).rejects.toThrow(
      new Error('Missing environment variable: DATABASE_URL')
    );
  });

  it('answers a delivery with no signature as the Lambda does', async () => {
    server = await startRunner(ENVIRONMENT, 0);
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('The runner has no port');

    const response = await fetch(`http://127.0.0.1:${address.port}/webhooks/stripe`, {
      method: 'POST',
      body: '{}',
    });

    expect([response.status, await response.text()]).toEqual([
      400,
      'Missing stripe-signature header',
    ]);
  });
});
