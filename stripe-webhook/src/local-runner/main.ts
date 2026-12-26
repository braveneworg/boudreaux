/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { WEBHOOK_PATH } from './http-server.js';
import { RUNNER_HOST, RUNNER_PORT, startRunner } from './runner.js';

// The entry of `pnpm run stripe:webhook` (root `package.json`). Never part of
// the deployed bundle: `handler.ts` is the Lambda's entry and imports nothing
// from this folder.

await startRunner();
console.info(`Stripe webhook runner: http://${RUNNER_HOST}:${RUNNER_PORT}${WEBHOOK_PATH}`);
