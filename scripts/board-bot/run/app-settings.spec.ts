/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ENV_MANIFEST } from '@/lib/config/env-manifest';

import { appSettings } from './app-settings';
import { dockerPlace, livePlace, type Place } from './place';

const LIVE: Place = livePlace({
  DATABASE_URL: 'mongodb+srv://placeholder.example.net/site',
  AWS_REGION: 'us-west-2',
  AWS_ACCESS_KEY_ID: 'placeholder-id',
  AWS_SECRET_ACCESS_KEY: 'placeholder-key',
  AWS_S3_BUCKET_NAME: 'media',
  SUBMISSION_UPLOADS_BUCKET: 'uploads',
});
const ADDRESSES = { appUrl: 'http://localhost:3199', standInUrl: 'http://127.0.0.1:4999' };

const settingsAt = (place: Place) => appSettings({ place, ...ADDRESSES });

describe('appSettings', () => {
  it('gives every setting the site knows a value, so that no env file fills one', () => {
    const settings = settingsAt(LIVE);
    // Next.js sets these two itself.
    const known = ENV_MANIFEST.map(({ name }) => name).filter(
      (name) => !['NEXT_RUNTIME', 'NEXT_PHASE'].includes(name)
    );

    expect(known.filter((name) => !(name in settings))).toEqual([]);
  });

  it('leaves empty every outside service the board does not need', () => {
    const settings = settingsAt(LIVE);

    expect(settings).toMatchObject({
      STRIPE_SECRET_KEY: '',
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
      GOOGLE_CLIENT_SECRET: '',
      CLOUDFRONT_PRIVATE_KEY_BASE64: '',
      CLOUDFRONT_DISTRIBUTION_ID: '',
      BIO_GENERATOR_LAMBDA_NAME: '',
      CONTACT_EMAIL: '',
      SMS_PROVIDER: '',
    });
  });

  it('sends every email and every Lambda call to the stand-in, live or not', () => {
    const wanted = {
      AWS_ENDPOINT_URL_SES: 'http://127.0.0.1:4999',
      AWS_ENDPOINT_URL_LAMBDA: 'http://127.0.0.1:4999',
      AWS_ENDPOINT_URL_SNS: 'http://127.0.0.1:4999',
      EMAIL_FROM: 'board-bot@example.invalid',
    };

    expect(settingsAt(LIVE)).toMatchObject(wanted);
    expect(settingsAt(dockerPlace)).toMatchObject(wanted);
  });

  it('keeps the files of a Docker run on this machine, and those of a live one in S3', () => {
    expect(settingsAt(dockerPlace).AWS_ENDPOINT_URL_S3).toBe('http://127.0.0.1:4999');
    expect(settingsAt(LIVE).AWS_ENDPOINT_URL_S3).toBe('');
  });

  it('signs sessions with a secret of its own, new each time', () => {
    const first = settingsAt(LIVE);
    const second = settingsAt(LIVE);

    expect(first.AUTH_SECRET?.length).toBeGreaterThanOrEqual(32);
    expect(first.JOB_CALLBACK_SECRET?.length).toBeGreaterThanOrEqual(32);
    expect(first.AUTH_SECRET).not.toBe(second.AUTH_SECRET);
    expect(first.AUTH_SECRET).not.toBe(first.JOB_CALLBACK_SECRET);
  });

  it('is not the end-to-end mode, which fakes the uploads and lifts the limits', () => {
    expect(settingsAt(dockerPlace)).toMatchObject({
      NODE_ENV: 'production',
      E2E_MODE: '',
      NEXT_PUBLIC_E2E_MODE: '',
      AUTH_URL: 'http://localhost:3199',
      PORT: '3199',
    });
  });
});
