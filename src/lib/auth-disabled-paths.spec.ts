/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { auth as AuthInstance } from './auth';

// `auth.spec.ts` mocks better-auth, so it can only prove which options are
// passed. This spec asks the REAL instance: which paths does it serve?

// setupTests.ts mocks '@/lib/auth' globally (see the note there); this spec
// exercises the real module, so lift that mock for this file.
vi.unmock('./auth');
vi.mock('server-only', () => ({}));
// Every request here is answered before it would read the database.
vi.mock('@/lib/mongoose', () => ({ dataConnection: vi.fn() }));
vi.mock('@/lib/auth/ban-evasion-hook', () => ({ assertNotBanEvading: vi.fn() }));
vi.mock('@/lib/auth/social-providers-config', () => ({
  buildSocialProvidersConfig: vi.fn(() => ({})),
  accountLinkingConfig: { enabled: true, trustedProviders: ['google', 'apple', 'facebook'] },
  resolveAppleClientSecret: vi.fn(() => null),
}));
vi.mock('@/lib/auth/apple-secret-expiry-monitor', () => ({
  startAppleSecretExpiryMonitor: vi.fn(),
}));
vi.mock('@/lib/auth/user-create-before-hook', () => ({ userCreateBeforeHook: vi.fn() }));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));
vi.mock('@/lib/repositories/user-repository', () => ({
  UserRepository: { findEmailById: vi.fn() },
}));

// A clearly-fake placeholder secret that is ≥32 chars (the validation
// threshold), built from filler so it is never mistaken for a credential.
const FAKE_TEST_SECRET = `test-secret-${'x'.repeat(32)}`;
const BASE_URL = 'http://localhost:3000';

describe('the auth paths this app serves', () => {
  let auth: typeof AuthInstance;

  beforeEach(async () => {
    vi.stubEnv('AUTH_SECRET', FAKE_TEST_SECRET);
    vi.stubEnv('AUTH_URL', BASE_URL);
    vi.stubEnv('NODE_ENV', 'development');
    ({ auth } = await import('./auth'));
  });

  const post = async (path: string): Promise<number> => {
    const response = await auth.handler(
      new Request(`${BASE_URL}/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: BASE_URL },
        body: JSON.stringify({ userId: '65a1b2c3d4e5f6a7b8c9d0e1', role: 'user' }),
      })
    );
    return response.status;
  };

  it.each(['/admin/remove-user', '/admin/remove-user?disableCookieCache=true', '/update-user'])(
    'does not serve %s',
    async (path) => {
      expect(await post(path)).toBe(404);
    }
  );

  // 401, not 404: the endpoint is there and asks for an admin session.
  it.each([
    '/admin/ban-user',
    '/admin/unban-user',
    '/admin/set-role',
    '/admin/revoke-user-sessions',
  ])('still serves %s', async (path) => {
    expect(await post(path)).toBe(401);
  });
});
