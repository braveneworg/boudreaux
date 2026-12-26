/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

const ssmClient = new SSMClient({});

/** Cached secret values — refreshed with latest webhookIpRanges each invocation. */
let cachedSecrets: ResolvedSecrets | null = null;
let cachedStaticSecrets: Omit<ResolvedSecrets, 'webhookIpRanges'> | null = null;

export interface ResolvedSecrets {
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  databaseUrl: string;
  webhookIpRanges: string;
}

/**
 * SSM parameter paths are passed as non-secret environment variables so that
 * the infrastructure definition (template.yaml) remains the single source of
 * truth for parameter names.
 */
const SSM_PATH_ENV_VARS = {
  stripeSecretKey: 'SSM_PATH_STRIPE_SECRET_KEY',
  stripeWebhookSecret: 'SSM_PATH_STRIPE_WEBHOOK_SECRET',
  databaseUrl: 'SSM_PATH_DATABASE_URL',
  webhookIpRanges: 'SSM_PATH_STRIPE_WEBHOOK_IP_RANGES',
} as const;

const fetchSsmParameter = async (path: string): Promise<string> => {
  const command = new GetParameterCommand({
    Name: path,
    WithDecryption: true,
  });

  const result = await ssmClient.send(command);
  const value = result.Parameter?.Value;

  if (!value) {
    throw new Error(`SSM parameter ${path} returned no value`);
  }

  return value;
};

/**
 * Fetches static secrets from SSM Parameter Store once per cold start and
 * refreshes webhookIpRanges on each invocation to avoid stale allowlists.
 *
 * Must be called once at the start of each cold-start invocation before
 * the Stripe client or the database is used.
 */
export const initSecrets = async (): Promise<ResolvedSecrets> => {
  const env = new Map(Object.entries(process.env));
  const resolvedPaths = new Map<keyof ResolvedSecrets, string>();

  for (const [key, envVar] of Object.entries(SSM_PATH_ENV_VARS)) {
    const path = env.get(envVar);
    if (!path) {
      throw new Error(`Missing environment variable: ${envVar}`);
    }
    resolvedPaths.set(key as keyof ResolvedSecrets, path);
  }

  const paths = Object.fromEntries(resolvedPaths) as Record<keyof ResolvedSecrets, string>;

  if (!cachedStaticSecrets) {
    const [stripeSecretKey, stripeWebhookSecret, databaseUrl] = await Promise.all([
      fetchSsmParameter(paths.stripeSecretKey),
      fetchSsmParameter(paths.stripeWebhookSecret),
      fetchSsmParameter(paths.databaseUrl),
    ]);
    cachedStaticSecrets = { stripeSecretKey, stripeWebhookSecret, databaseUrl };
  }

  const webhookIpRanges = await fetchSsmParameter(paths.webhookIpRanges);

  cachedSecrets = { ...cachedStaticSecrets, webhookIpRanges };
  return cachedSecrets;
};

/**
 * Keeps secrets that were read somewhere other than SSM where `getSecrets`
 * finds them, and answers them. The local runner (`src/local-runner/`) reads
 * its own from the environment.
 */
export const setSecrets = (secrets: ResolvedSecrets): ResolvedSecrets => {
  cachedSecrets = secrets;
  return secrets;
};

/**
 * Returns the cached secrets. Throws if neither `initSecrets()` nor
 * `setSecrets()` has filled the cache.
 */
export const getSecrets = (): ResolvedSecrets => {
  if (!cachedSecrets) {
    throw new Error('Secrets not initialized — call initSecrets() before accessing secrets');
  }
  return cachedSecrets;
};
