/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { config } from 'dotenv';

/**
 * The values in this checkout's env files, as the site would read them:
 * `.env.local` before `.env`. They are answered and set nowhere, so nothing
 * the bot starts inherits them, and nobody prints them.
 */
export const readEnvFiles = (): Record<string, string> =>
  config({ path: ['.env.local', '.env'], processEnv: {}, quiet: true }).parsed ?? {};
