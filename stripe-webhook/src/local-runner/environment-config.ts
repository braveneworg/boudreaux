/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { setSecrets } from '../lib/secrets.js';

import type { WebhookConfig } from '../handler.js';

/**
 * The addresses the handler takes deliveries from: this machine's, since the
 * runner listens on no other and `stripe listen` forwards from it.
 */
const LOOPBACK_ALLOWLIST = '127.0.0.1,::1';

const required = (name: string, value: string | undefined): string => {
  if (!value) {
    // The name alone: a value never reaches a message or a log.
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
};

/**
 * The config of the local runner's handler: the environment answers what SSM
 * answers for the Lambda.
 *
 * - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `DATABASE_URL` are the
 *   secrets. `loadSecrets` rejects, by the name alone, when one is not set.
 * - `STRIPE_WEBHOOK_PAUSED` set to exactly `true` pauses deliveries, as the
 *   SSM parameter does in production.
 *
 * The environment is read again at every delivery, never kept.
 *
 * @param env - the environment to read
 */
export const environmentConfig = (env: NodeJS.ProcessEnv): WebhookConfig => ({
  isPaused: async () => env.STRIPE_WEBHOOK_PAUSED === 'true',
  loadSecrets: async () =>
    setSecrets({
      stripeSecretKey: required('STRIPE_SECRET_KEY', env.STRIPE_SECRET_KEY),
      stripeWebhookSecret: required('STRIPE_WEBHOOK_SECRET', env.STRIPE_WEBHOOK_SECRET),
      databaseUrl: required('DATABASE_URL', env.DATABASE_URL),
      webhookIpRanges: LOOPBACK_ALLOWLIST,
    }),
});
