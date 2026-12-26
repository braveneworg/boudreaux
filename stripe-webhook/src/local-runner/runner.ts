/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { webhookHandler } from '../handler.js';
import { environmentConfig } from './environment-config.js';
import { createWebhookServer } from './http-server.js';

import type { Server } from 'node:http';

/** Where the runner listens: this machine only. */
export const RUNNER_HOST = '127.0.0.1';

/** The port `pnpm run stripe` forwards to (root `package.json`). */
export const RUNNER_PORT = 4242;

/**
 * Starts the local runner of the Stripe webhook: the Lambda's own handler
 * behind an HTTP server on this machine, with its pause and its secrets read
 * from the environment where the Lambda reads SSM. Nothing else differs, so
 * what a developer sees locally is what production does with the same event.
 *
 * It writes purchases to the database `DATABASE_URL` names, and sends the
 * confirmation email through SES where `EMAIL_FROM` is set.
 *
 * @param env - the environment the secrets and the pause are read from
 * @param port - the port to listen on; 0 lets the system pick one
 * @returns the listening server
 * @throws by the name alone, when a secret is not set — before it listens
 */
export const startRunner = async (
  env: NodeJS.ProcessEnv = process.env,
  port: number = RUNNER_PORT
): Promise<Server> => {
  const config = environmentConfig(env);
  await config.loadSecrets();
  const server = createWebhookServer(webhookHandler(config));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, RUNNER_HOST, resolve);
  });
  return server;
};
