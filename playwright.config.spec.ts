/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FEATURE_GROUPS,
  evaluateFeatureGroup,
  presentEnvNames,
} from './src/lib/config/env-manifest';
import { SOCIAL_PROVIDER_IDS } from './src/lib/config/social-providers';

const BLANKED_CLOUDFRONT_KEYS = [
  'CLOUDFRONT_KEY_PAIR_ID',
  'CLOUDFRONT_PRIVATE_KEY_BASE64',
  'CLOUDFRONT_DISTRIBUTION_ID',
] as const;

/** Re-import the config so it reads the current (stubbed) `CI` value. */
const webServer = async () => {
  vi.resetModules();
  const { default: config } = await import('./playwright.config');
  return Array.isArray(config.webServer) ? config.webServer[0] : config.webServer;
};

const webServerEnv = async (): Promise<Record<string, string | undefined>> =>
  (await webServer())?.env ?? {};

describe('playwright.config web server env', () => {
  describe.each([
    { mode: 'local', ci: '', port: '3099' },
    { mode: 'CI', ci: 'true', port: '3000' },
  ])('in $mode mode', ({ ci, port }) => {
    beforeEach(() => {
      vi.stubEnv('CI', ci);
    });

    it(`loads the config for this mode (port ${port})`, async () => {
      const env = await webServerEnv();

      expect(env.PORT).toBe(port);
    });

    // An absent or undefined key lets Next.js fill it from the copied `.env*`;
    // only an empty string keeps the live CloudFront keys out, as in CI.
    it.each(BLANKED_CLOUDFRONT_KEYS)('blanks %s with an empty string', async (key) => {
      const env = await webServerEnv();

      expect(env).toHaveProperty(key, '');
    });

    // Attachments run on the local upload sink and the fake re-encode; a real
    // bucket or Lambda named in an env file must never reach this server.
    it.each(['SUBMISSION_UPLOADS_BUCKET', 'SUBMISSION_REENCODER_LAMBDA_NAME'])(
      'blanks %s with an empty string',
      async (key) => {
        expect(await webServerEnv()).toHaveProperty(key, '');
      }
    );

    // The pages render a button only for a registered provider, and the
    // auth E2E specs click every one of them.
    it('registers every social provider so every button renders', async () => {
      const present = presentEnvNames(await webServerEnv());
      const states = FEATURE_GROUPS.filter(({ id }) =>
        (SOCIAL_PROVIDER_IDS as readonly string[]).includes(id)
      ).map((group) => [group.id, evaluateFeatureGroup(group, present).state]);

      expect(Object.fromEntries(states)).toEqual({
        google: 'enabled',
        facebook: 'enabled',
        twitter: 'enabled',
        apple: 'enabled',
      });
    });

    it.each(['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY_BASE64'])(
      'blanks %s so a local Apple key is never read',
      async (key) => {
        expect(await webServerEnv()).toHaveProperty(key, '');
      }
    );
  });
});

describe('playwright.config build folder', () => {
  it('keeps a local run out of the folder a dev server of this checkout uses', async () => {
    vi.stubEnv('CI', '');

    expect((await webServerEnv()).E2E_DIST_DIR).toBe('.next/e2e');
    expect((await webServer())?.command).not.toContain('.next/dev');
  });

  it('leaves CI on the build it was given', async () => {
    vi.stubEnv('CI', 'true');

    expect(await webServerEnv()).not.toHaveProperty('E2E_DIST_DIR');
  });
});
