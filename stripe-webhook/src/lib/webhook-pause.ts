/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { GetParameterCommand, ParameterNotFound, SSMClient } from '@aws-sdk/client-ssm';

/** How long an answer is kept: a pause takes up to this long to apply. */
const PAUSE_READ_EVERY_MS = 60_000;

const ssmClient = new SSMClient({});

let lastRead: { paused: boolean; at: number } | null = null;

const readPause = async (path: string): Promise<boolean> => {
  try {
    const { Parameter } = await ssmClient.send(new GetParameterCommand({ Name: path }));
    return Parameter?.Value === 'true';
  } catch (error) {
    // The parameter exists only once a pause has been set.
    if (error instanceof ParameterNotFound) {
      return false;
    }
    throw error;
  }
};

/**
 * Whether deliveries are paused: true while the SSM parameter the template
 * names in `SSM_PATH_STRIPE_WEBHOOK_PAUSED` holds exactly `true`.
 * `.github/workflows/maintenance.yml` sets and clears it around a database
 * change. The answer is kept for a minute, so a cold start or a minute's
 * deliveries cost one SSM read.
 *
 * @param now - the current time in milliseconds
 * @returns true while the webhook must answer every delivery with 503
 * @throws when the template names no parameter, or SSM cannot be read
 */
export const isWebhookPaused = async (now: number = Date.now()): Promise<boolean> => {
  const path = process.env.SSM_PATH_STRIPE_WEBHOOK_PAUSED;
  if (!path) {
    throw new Error('Missing environment variable: SSM_PATH_STRIPE_WEBHOOK_PAUSED');
  }
  if (lastRead && now - lastRead.at < PAUSE_READ_EVERY_MS) {
    return lastRead.paused;
  }
  const paused = await readPause(path);
  lastRead = { paused, at: now };
  return paused;
};
