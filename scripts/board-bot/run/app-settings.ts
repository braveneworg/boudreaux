/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomBytes } from 'node:crypto';

import { ENV_MANIFEST } from '@/lib/config/env-manifest';
import { CONSTANTS } from '@/lib/constants';

import type { Place } from './place';

/** Where the bot's own build of the site goes: `.next` itself is a developer's. */
export const BUILD_FOLDER = '.next/board-bot';

/** The site's public files. Only the browser reads them, from the real address. */
const CDN = 'https://cdn.fakefourrecords.com';

/** Cloudflare's key for a widget that always passes. */
const PASSING_SITE_KEY = '1x00000000000000000000AA';

/** Settings Next.js gives itself: a value from here would be in its way. */
const SET_BY_NEXT = new Set(['NEXT_RUNTIME', 'NEXT_PHASE']);

/** The settings a build takes in. They hold no secret and are the same live or not. */
export interface BuildInput {
  appUrl: string;
}

interface AppInput extends BuildInput {
  place: Place;
  /** Where the bot answers for SES, Lambda and, off the live site, S3. */
  standInUrl: string;
}

/**
 * Every setting the site knows, empty. Next.js fills a setting that is not
 * given from the env files, whose values are live; an empty one counts as
 * given, so nothing of theirs reaches the bot's copy unseen.
 */
const nothingFromEnvFiles = (): Record<string, string> =>
  Object.fromEntries(
    ENV_MANIFEST.map(({ name }) => name)
      .filter((name) => !SET_BY_NEXT.has(name))
      .map((name) => [name, ''])
  );

/** The settings of the bot's build of the site: a production one, served from this machine. */
export const buildSettings = ({ appUrl }: BuildInput): Record<string, string> => ({
  ...nothingFromEnvFiles(),
  NODE_ENV: 'production',
  SKIP_ENV_VALIDATION: 'true',
  SKIP_CDN_ASSET_PREFIX: 'true',
  E2E_DIST_DIR: BUILD_FOLDER,
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_BASE_URL: appUrl,
  NEXT_PUBLIC_CDN_DOMAIN: CDN,
  NEXT_PUBLIC_CLOUDFLARE_SITE_KEY: PASSING_SITE_KEY,
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_placeholder',
});

const newSecret = (): string => randomBytes(32).toString('hex');

/**
 * The settings the bot's copy of the site runs with. It is the real site on
 * the run's database and storage, and nothing else outside: email, texts and
 * Lambda calls go to the stand-in. Sessions are signed with a secret made
 * for this run, so a bot's cookie opens nothing on the live site.
 */
export const appSettings = ({ place, appUrl, standInUrl }: AppInput): Record<string, string> => ({
  ...buildSettings({ appUrl }),
  // This machine only: for a live run it is the site, on the live database.
  HOSTNAME: 'localhost',
  PORT: new URL(appUrl).port,
  DATABASE_URL: place.databaseUrl,
  AUTH_SECRET: newSecret(),
  AUTH_URL: appUrl,
  JOB_CALLBACK_SECRET: newSecret(),
  CDN_DOMAIN: CDN,
  CLOUDFLARE_SECRET: CONSTANTS.TURNSTILE.TEST_SECRET,
  EMAIL_FROM: 'board-bot@example.invalid',
  AWS_REGION: place.storage.region,
  AWS_ACCESS_KEY_ID: place.storage.accessKeyId,
  AWS_SECRET_ACCESS_KEY: place.storage.secretAccessKey,
  AWS_S3_BUCKET_NAME: place.storage.mediaBucket,
  SUBMISSION_UPLOADS_BUCKET: place.storage.uploadsBucket,
  SUBMISSION_REENCODER_LAMBDA_NAME: 'board-bot-reencoder',
  AWS_ENDPOINT_URL_SES: standInUrl,
  AWS_ENDPOINT_URL_LAMBDA: standInUrl,
  AWS_ENDPOINT_URL_SNS: standInUrl,
  AWS_ENDPOINT_URL_S3: place.storage.isLocal ? standInUrl : '',
});
