/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type * as AuthModule from './auth';
import type { Mock } from 'vitest';

// setupTests.ts mocks '@/lib/auth' globally (see the note there); this spec
// exercises the real module, so lift that mock for this file.
vi.unmock('./auth');
vi.mock('server-only', () => ({}));
vi.mock('better-auth', () => ({ betterAuth: vi.fn(() => ({})) }));
vi.mock('better-auth/next-js', () => ({ nextCookies: vi.fn(() => ({})) }));
vi.mock('better-auth/plugins', () => ({
  admin: vi.fn(() => ({})),
  magicLink: vi.fn(() => ({})),
}));
// Stable sentinels, so identity survives `vi.resetModules()` between cases.
const { authDatabaseSentinel, turnstileGateBeforeHookSentinel } = vi.hoisted(() => ({
  authDatabaseSentinel: vi.fn(),
  turnstileGateBeforeHookSentinel: vi.fn(),
}));
vi.mock('@/lib/auth/auth-database', () => ({
  authDatabase: authDatabaseSentinel,
  AUTH_COLLECTIONS: {
    user: { modelName: 'users' },
    account: { modelName: 'accounts' },
    session: { modelName: 'sessions' },
    verification: { modelName: 'verifications' },
  },
}));
vi.mock('@/lib/auth/ban-evasion-hook', () => ({ assertNotBanEvading: vi.fn() }));
vi.mock('@/lib/auth/social-providers-config', () => ({
  buildSocialProvidersConfig: vi.fn(() => ({ google: { clientId: 'g', clientSecret: 'gs' } })),
  accountLinkingConfig: {
    enabled: true,
    trustedProviders: ['google', 'apple', 'facebook'],
  },
  resolveAppleClientSecret: vi.fn(() => null),
}));
// The real-production path (isProductionRuntime === true) boots the Apple
// secret expiry monitor at module load — stub it so the wiring tests can
// exercise that branch without touching the real telemetry loop.
vi.mock('@/lib/auth/apple-secret-expiry-monitor', () => ({
  startAppleSecretExpiryMonitor: vi.fn(),
}));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findEmailById: vi.fn() },
}));
vi.mock('@/lib/services/signup-settings-service', () => ({
  SignupSettingsService: {
    areSignupsPaused: vi.fn().mockResolvedValue(false),
    isEnvForced: vi.fn(() => false),
  },
}));
// The create hook reads the consent cookie (next/headers) — stub it to "no
// consent" so this node-env wiring test exercises only the username backfill.
vi.mock('@/lib/auth/signup-consent', () => ({
  readAndClearSignupConsent: vi.fn(async () => null),
}));
vi.mock('@/lib/auth/turnstile-gate-hook', () => ({
  turnstileGateBeforeHook: turnstileGateBeforeHookSentinel,
}));

// A clearly-fake placeholder secret that is ≥32 chars (the validation
// threshold). Built from a repeated filler so it carries no real entropy and
// is never mistaken for a credential.
const FAKE_TEST_SECRET = `test-secret-${'x'.repeat(32)}`;

/** What a development server is given. */
const DEVELOPMENT = {
  AUTH_SECRET: FAKE_TEST_SECRET,
  SKIP_ENV_VALIDATION: '',
  NODE_ENV: 'development',
};
/** What the live server is given. */
const PRODUCTION = { ...DEVELOPMENT, NODE_ENV: 'production', E2E_MODE: '' };

/** Load `auth.ts` afresh with these variables set. */
const loadAuth = async (variables: Record<string, string>): Promise<typeof AuthModule> => {
  vi.resetModules();
  for (const [name, value] of Object.entries(variables)) vi.stubEnv(name, value);
  return import('./auth');
};

/** The options `auth.ts` hands to better-auth. */
const loadConfig = async (variables: Record<string, string> = DEVELOPMENT) => {
  await loadAuth(variables);
  const { betterAuth } = await import('better-auth');
  // Safe: better-auth is mocked above, so this is the mock.
  return (betterAuth as unknown as Mock).mock.lastCall?.[0];
};

/** The options `auth.ts` hands to the magic-link plugin. */
const loadMagicLinkOptions = async (variables: Record<string, string>) => {
  await loadAuth(variables);
  const { magicLink } = await import('better-auth/plugins');
  // Safe: the plugins are mocked above, so this is the mock.
  return (magicLink as unknown as Mock).mock.lastCall?.[0];
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('src/lib/auth — what better-auth is given', () => {
  it('stores through the application’s own connection', async () => {
    expect((await loadConfig()).database).toBe(authDatabaseSentinel);
  });

  it('keeps each table in the collection of its model', async () => {
    expect(await loadConfig()).toMatchObject({
      user: { modelName: 'users' },
      account: { modelName: 'accounts' },
      session: { modelName: 'sessions' },
      verification: { modelName: 'verifications' },
    });
  });

  it('lets MongoDB’s own ids stand', async () => {
    expect((await loadConfig()).advanced.database).toEqual({ generateId: false });
  });

  it('is given the social providers there are credentials for', async () => {
    expect((await loadConfig()).socialProviders).toEqual({
      google: { clientId: 'g', clientSecret: 'gs' },
    });
  });

  it('links accounts for the providers that prove an email, which Twitter does not', async () => {
    expect((await loadConfig()).account.accountLinking).toEqual({
      enabled: true,
      trustedProviders: ['google', 'apple', 'facebook'],
    });
  });

  // `username` rides along on the session so the client `useSession()` can render
  // the `@username` profile link. Only the change-username action writes it, so it
  // is `input: false`: never writable through better-auth's updateUser.
  it('exposes username as a field only the server writes', async () => {
    expect((await loadConfig()).user.additionalFields.username).toEqual({
      type: 'string',
      required: false,
      input: false,
    });
  });

  // `username` is unique, and better-auth's own create paths (a magic link for an
  // unknown email, a first OAuth sign-in) set none, which would collide on the
  // second such user (see backfill-username-hook.spec).
  it('gives a new user a placeholder username', async () => {
    const { databaseHooks } = await loadConfig();

    const created = await databaseHooks.user.create.before({ email: 'new@example.com' });

    expect(created.data.username).toEqual(expect.any(String));
  });

  // Browser POSTs to /sign-in/social and /sign-in/magic-link must carry the
  // Turnstile gate cookie; the hook is the server-side half of that gate.
  it('asks the Turnstile gate before every auth request', async () => {
    expect((await loadConfig()).hooks.before).toBe(turnstileGateBeforeHookSentinel);
  });

  // The operational kill switch: the magic-link verify step then refuses an
  // unknown email instead of making an account.
  it.each([
    ['true', true],
    ['', false],
  ])('with AUTH_DISABLE_SIGNUP "%s", sets disableSignUp to %s', async (flag, disabled) => {
    const options = await loadMagicLinkOptions({ ...DEVELOPMENT, AUTH_DISABLE_SIGNUP: flag });

    expect(options.disableSignUp).toBe(disabled);
  });
});

describe('src/lib/auth — AUTH_SECRET + E2E_MODE guards', () => {
  it('throws when E2E_MODE is true in production', async () => {
    await expect(loadAuth({ ...PRODUCTION, E2E_MODE: 'true' })).rejects.toThrow(
      'E2E_MODE must not be enabled in production'
    );
  });

  it('throws when AUTH_SECRET is missing', async () => {
    await expect(loadAuth({ ...DEVELOPMENT, AUTH_SECRET: '' })).rejects.toThrow(
      'AUTH_SECRET environment variable is required'
    );
  });

  it('throws when AUTH_SECRET is too short', async () => {
    await expect(loadAuth({ ...DEVELOPMENT, AUTH_SECRET: 'short' })).rejects.toThrow(
      'AUTH_SECRET must be at least 32 characters long'
    );
  });

  it('does not throw when E2E_MODE is true in development', async () => {
    await expect(loadAuth({ ...DEVELOPMENT, E2E_MODE: 'true' })).resolves.toBeDefined();
  });
});

describe('src/lib/auth — rate limiter scoping', () => {
  // better-auth turns its limiter on whenever NODE_ENV is 'production', which the
  // CI E2E standalone also is (parallel workers sharing one IP → get-session 429s).
  // The guard above needs SKIP_ENV_VALIDATION there, so the module does not throw.
  it('disables the rate limiter under E2E (production + E2E_MODE)', async () => {
    const variables = { ...PRODUCTION, E2E_MODE: 'true', SKIP_ENV_VALIDATION: 'true' };

    expect((await loadConfig(variables)).rateLimit).toMatchObject({ enabled: false });
  });

  it('enables the rate limiter in real production (no E2E_MODE)', async () => {
    expect((await loadConfig(PRODUCTION)).rateLimit).toMatchObject({ enabled: true });
  });

  // better-auth's default (100 per 10 s per IP + path) would answer a shared IP's
  // 101st page load with its own 429, well under the nginx session zone (30 r/s).
  // Keep the two ceilings equal (ADR-0013).
  it('gives /get-session 300 per 10 s, matching the nginx session zone', async () => {
    expect((await loadConfig(PRODUCTION)).rateLimit).toMatchObject({
      customRules: { '/get-session': { window: 10, max: 300 } },
    });
  });

  // A custom rule on /sign-in* or a global window/max would loosen the built-in
  // 3-per-10 s brute-force caps; only the session read is widened.
  it('leaves every other auth path on better-auth defaults', async () => {
    const { rateLimit } = await loadConfig(PRODUCTION);

    expect(Object.keys(rateLimit.customRules)).toEqual(['/get-session']);
    expect(rateLimit).not.toHaveProperty('window');
    expect(rateLimit).not.toHaveProperty('max');
  });
});
