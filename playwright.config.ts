import { defineConfig, devices } from '@playwright/test';

import { E2E_AUTH_SECRET } from './e2e/helpers/auth-constants';
import { requireE2eDatabaseUrl } from './scripts/database/e2e-url';
import { CONSTANTS } from './src/lib/constants';

// Shared with global-setup + the disposable-session helper so the web server
// signs/verifies session cookies with the exact secret the harness mints with.
const AUTH_SECRET = E2E_AUTH_SECRET;
// Throws for any database but the Docker one, before anything starts.
const E2E_DATABASE_URL = requireE2eDatabaseUrl();

const IS_CI = !!process.env.CI;
const E2E_PORT = IS_CI ? '3000' : '3099';
/** A local run's build folder: `.next` itself is for the developer's own dev server. */
const LOCAL_DIST_DIR = '.next/e2e';
// Use 127.0.0.1 (not "localhost") so the standalone server's internal
// SSR fetches resolve to the same interface the server is bound to.
// On macOS, Node resolves "localhost" to IPv6 (::1) first while the
// standalone server binds IPv4-only (0.0.0.0), causing internal fetches
// to fail and pages to render the not-found state.
const E2E_HOST = '127.0.0.1';
const E2E_BASE_URL = `http://${E2E_HOST}:${E2E_PORT}`;
const PLAYWRIGHT_REPORT_OUTPUT = process.env.PLAYWRIGHT_HTML_REPORT || 'e2e/playwright-report';
const PLAYWRIGHT_TEST_OUTPUT = process.env.PLAYWRIGHT_TEST_OUTPUT || 'e2e/test-results';

export default defineConfig({
  testDir: './e2e/tests',
  fullyParallel: true,
  forbidOnly: IS_CI,
  // No retries anywhere. A retry hid the cross-spec races that PR #804
  // fixed: each had passed CI on its second try. CI fails as a local run does.
  retries: 0,
  timeout: IS_CI ? 45_000 : 30_000,
  expect: {
    timeout: 10_000,
  },
  globalTimeout: IS_CI ? 1_800_000 : undefined, // 30 minutes
  workers: IS_CI ? '50%' : 1,
  reporter: IS_CI
    ? [['blob', { outputDir: './blob-report' }], ['github']]
    : [['list'], ['html', { outputFolder: PLAYWRIGHT_REPORT_OUTPUT, open: 'never' }]],

  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',

  outputDir: PLAYWRIGHT_TEST_OUTPUT,

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || E2E_BASE_URL,
    // Without retries 'on-first-retry' never records; the failing run is the
    // only run, so it keeps its trace (CI uploads e2e/test-results on failure).
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    navigationTimeout: 30_000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: IS_CI
      ? 'node .next/standalone/server.js'
      : `rm -f ${LOCAL_DIST_DIR}/dev/lock && next dev --turbopack -p ${E2E_PORT}`,
    url: E2E_BASE_URL,
    reuseExistingServer: false,
    timeout: IS_CI ? 60_000 : 120_000, // 1 min in CI (pre-built), 2 min locally
    env: {
      NODE_ENV: IS_CI ? 'production' : 'development',
      // Bind every interface, not 127.0.0.1. NextURL renames a 127.0.0.1
      // host to localhost, so the router sees the proxy's same-URL rewrite
      // as another origin and proxies the request to itself until it hangs.
      HOSTNAME: '0.0.0.0',
      PORT: E2E_PORT,
      E2E_MODE: 'true',
      // CI serves a build that already has its folder.
      ...(!IS_CI && { E2E_DIST_DIR: LOCAL_DIST_DIR }),
      DATABASE_URL: E2E_DATABASE_URL,
      AUTH_SECRET,
      AUTH_URL: E2E_BASE_URL,
      NEXT_PUBLIC_BASE_URL: E2E_BASE_URL,
      NEXT_PUBLIC_E2E_MODE: 'true',
      // Use the deterministic bio-generation fixture instead of invoking the
      // AWS Lambda / Gemini during E2E so the admin "Generate bios" flow is
      // offline and reproducible.
      BIO_GENERATOR_FAKE: 'true',
      // Fake-mode callbacks are signed like the Lambda's (ADR-0014); this
      // dummy value only has to satisfy the length floor. Not a secret.
      JOB_CALLBACK_SECRET: 'e2e-job-callback-secret-not-a-secret-00',
      NEXT_PUBLIC_CLOUDFLARE_SITE_KEY: '1x00000000000000000000AA',
      NEXT_PUBLIC_CLOUDFLARE_TEST_SITE_KEY: '1x00000000000000000000AA',
      CLOUDFLARE_SECRET: CONSTANTS.TURNSTILE.TEST_SECRET,
      SKIP_ENV_VALIDATION: 'true',
      // CI sets no CloudFront keys, so videos play from the local E2E file.
      // Blank them with '' and never leave them out: Playwright passes the
      // parent env through and Next.js fills any undefined key from `.env*`.
      CLOUDFRONT_KEY_PAIR_ID: '',
      CLOUDFRONT_PRIVATE_KEY_BASE64: '',
      CLOUDFRONT_DISTRIBUTION_ID: '',
      // Submission attachments use the local upload sink and the fake
      // re-encode under E2E. Blanked for the same reason: an env file that
      // one day names the real bucket or Lambda must not reach this server.
      SUBMISSION_UPLOADS_BUCKET: '',
      SUBMISSION_REENCODER_LAMBDA_NAME: '',
      // The sign-in and profile pages render a button only for a provider
      // the server registered (enabledSocialProviders), so the E2E server
      // registers all four with dummy, non-secret credentials. No spec
      // completes an OAuth round trip; they assert the client initiates one.
      // Apple's key material is blanked so the static secret is used and a
      // local `.env*` key is never read.
      GOOGLE_CLIENT_ID: 'e2e-google-client-id',
      GOOGLE_CLIENT_SECRET: 'e2e-google-client-secret-not-a-secret',
      FACEBOOK_CLIENT_ID: 'e2e-facebook-client-id',
      FACEBOOK_CLIENT_SECRET: 'e2e-facebook-client-secret-not-a-secret',
      TWITTER_CLIENT_ID: 'e2e-twitter-client-id',
      TWITTER_CLIENT_SECRET: 'e2e-twitter-client-secret-not-a-secret',
      APPLE_CLIENT_ID: 'e2e.apple.client',
      APPLE_CLIENT_SECRET: 'e2e-apple-client-secret-not-a-secret',
      APPLE_TEAM_ID: '',
      APPLE_KEY_ID: '',
      APPLE_PRIVATE_KEY_BASE64: '',
      // The carousel rotation speed is NOT env-driven — it comes from the
      // SiteSettings row seeded in e2e/helpers/seed-test-db.ts (pinned to
      // the 3s service minimum for fast, non-flaky rotation tests).
    },
  },
});
