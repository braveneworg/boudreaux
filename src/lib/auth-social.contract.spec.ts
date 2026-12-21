/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { SIGNUP_CONSENT_COOKIE } from '@/lib/auth/signup-consent';
import { authBrowser, type AuthBrowser, stubAuthEnv } from '@/test-utils/auth-browser';
import {
  deleteRows,
  ensureUniqueIndex,
  findRowIds,
  readRow,
  readDocument,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import {
  connect,
  FAKE_PROVIDER_ENV,
  providersSay,
  signInWith,
  type SocialProvider,
} from '@/test-utils/fake-oauth-providers';

import type { auth as AuthInstance } from './auth';

// Contract: each social sign-in, and connecting and disconnecting an account,
// through the real better-auth instance on a real MongoDB. The providers are
// stand-ins; everything after them is real. Runs only under
// `pnpm run test:db`.

const consentCookie = vi.hoisted(() => ({ value: '' }));
vi.unmock('@/lib/auth');
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SIGNUP_CONSENT_COOKIE && consentCookie.value !== ''
        ? { value: consentCookie.value }
        : undefined,
    delete: () => undefined,
    set: () => undefined,
  }),
  headers: async () => new Headers(),
}));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));

const prefix = `contract-${randomUUID()}`;
const { seed, removeSeeded } = sampleSeeder(`${prefix}:`);
const emailOf = (name: string): string => `${prefix}-${name}@example.com`;
const accountOf = (name: string): string => `${prefix}-${name}`;
const profileOf = (name: string) => ({ accountId: accountOf(name), email: emailOf(name), name });
const PROVIDERS: SocialProvider[] = ['apple', 'facebook', 'google', 'twitter'];
const seeded = new Map<string, string>();
const seededId = (name: string): string => seeded.get(name) ?? '';

let auth: typeof AuthInstance;

const userIdOf = async (name: string): Promise<string> => {
  const [id = ''] = await findRowIds('user', { email: emailOf(name) });
  return id;
};

const accountsOf = async (name: string) => findRowIds('account', { accountId: accountOf(name) });

beforeAll(async () => {
  stubAuthEnv(FAKE_PROVIDER_ENV);
  await ensureUniqueIndex('user', ['email'], 'User_email_key');
  await ensureUniqueIndex(
    'account',
    ['providerId', 'accountId'],
    'Account_providerId_accountId_key'
  );
  for (const provider of PROVIDERS) {
    const name = `linking-${provider}`;
    seeded.set(name, await seed('user', { email: emailOf(name), emailVerified: true }));
  }
  seeded.set('unproved', await seed('user', { email: emailOf('unproved'), emailVerified: false }));
  ({ auth } = await import('./auth'));
});

beforeEach(() => {
  stubAuthEnv(FAKE_PROVIDER_ENV);
  consentCookie.value = '';
});

afterAll(async () => {
  const users = await findRowIds('user', { email: { startsWith: prefix } });
  await deleteRows('session', { userId: users });
  await deleteRows('account', { accountId: { startsWith: prefix } });
  await deleteRows('user', { id: users });
  await removeSeeded();
});

describe('social sign-in (Docker Mongo contract)', () => {
  it.each(PROVIDERS)(
    'makes a user, an account and a session for a first %s sign-in',
    async (provider) => {
      const name = `first-${provider}`;
      const browser = authBrowser(auth);
      providersSay(profileOf(name));

      expect(await signInWith(browser, provider)).toBe('/');

      const userId = await userIdOf(name);
      expect(await browser.session()).toMatchObject({
        user: { id: userId, email: emailOf(name), name, role: 'user' },
        session: { userId },
      });
      const [accountId = ''] = await accountsOf(name);
      expect(await readDocument('account', accountId)).toMatchObject({ providerId: provider });
    }
  );

  it.each(PROVIDERS)('finds the same user again on a second %s sign-in', async (provider) => {
    const name = `again-${provider}`;
    providersSay(profileOf(name));
    await signInWith(authBrowser(auth), provider);
    const browser = authBrowser(auth);

    await signInWith(browser, provider);

    expect((await browser.session())?.user.id).toBe(await userIdOf(name));
    expect(await accountsOf(name)).toHaveLength(1);
  });

  it.each(PROVIDERS)('joins %s to the user who proved the same email', async (provider) => {
    const name = `linking-${provider}`;
    const browser = authBrowser(auth);
    providersSay(profileOf(name));

    await signInWith(browser, provider);

    expect((await browser.session())?.user.id).toBe(seededId(name));
  });

  it('does not join a user who never proved their email', async () => {
    const browser = authBrowser(auth);
    providersSay(profileOf('unproved'));

    expect(await signInWith(browser, 'google')).toContain('error=account_not_linked');
    expect(await browser.session()).toBeNull();
    expect(await accountsOf('unproved')).toEqual([]);
  });
});

describe('a social sign-up (Docker Mongo contract)', () => {
  it('stores what the new user agreed to on the signup card', async () => {
    const at = new Date('2026-12-01T10:00:00.000Z');
    consentCookie.value = JSON.stringify({ t: at.toISOString(), sms: true, email: false });
    providersSay(profileOf('agreed'));

    await signInWith(authBrowser(auth), 'google');

    const fields = [
      'termsAcceptedAt',
      'termsAndConditions',
      'allowSmsNotifications',
      'allowEmailNotifications',
    ] as const;
    expect(await readRow('user', await userIdOf('agreed'), fields)).toEqual({
      termsAcceptedAt: at,
      termsAndConditions: true,
      allowSmsNotifications: true,
      allowEmailNotifications: false,
    });
  });
});

const listOf = async (browser: AuthBrowser): Promise<Array<{ id: string; providerId: string }>> =>
  (await browser.get('/list-accounts')).json();

/** The browser of a new user who signed in with Google, then connected Facebook. */
const browserWithTwo = async (name: string): Promise<AuthBrowser> => {
  const browser = authBrowser(auth);
  providersSay(profileOf(name));
  await signInWith(browser, 'google');
  await connect(browser, 'facebook');
  return browser;
};

describe('connected accounts (Docker Mongo contract)', () => {
  it('connects a second provider to the user signed in', async () => {
    const browser = await browserWithTwo('connecting');

    const listed = (await listOf(browser)).map(({ providerId }) => providerId);

    expect(listed.sort()).toEqual(['facebook', 'google']);
  });

  it('disconnects one of two', async () => {
    const browser = await browserWithTwo('leaving-one');
    const google = (await listOf(browser)).find(({ providerId }) => providerId === 'google');

    expect((await browser.post('/unlink-account', { accountId: google?.id })).status).toBe(200);

    expect((await listOf(browser)).map(({ providerId }) => providerId)).toEqual(['facebook']);
  });

  it('refuses to disconnect the last account', async () => {
    const browser = authBrowser(auth);
    providersSay(profileOf('last'));
    await signInWith(browser, 'google');
    const [account] = await listOf(browser);

    const refused = await browser.post('/unlink-account', { accountId: account?.id });

    expect(refused.status).toBe(400);
    expect(await accountsOf('last')).toHaveLength(1);
  });
});
