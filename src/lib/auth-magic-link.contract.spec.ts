/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { SIGNUP_CONSENT_COOKIE } from '@/lib/auth/signup-consent';
import { sendMagicLinkEmail } from '@/lib/email/send-magic-link-email';
import { AUTH_ORIGIN, authBrowser, stubAuthEnv } from '@/test-utils/auth-browser';
import {
  countRows,
  deleteRows,
  ensureUniqueIndex,
  findRowIds,
  readDocument,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import type { auth as AuthInstance } from './auth';

// Contract: a magic link from the request to the session, through the real
// better-auth instance on a real MongoDB. Only the email is a stand-in. Runs
// only under `pnpm run test:db`.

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
const soon = new Date(Date.now() + 60_000);
const EXPIRED = `${AUTH_ORIGIN}/?error=INVALID_TOKEN`;

let auth: typeof AuthInstance;
let memberId = '';

/** Ask for a link as the sign-in form does, and answer the one the email holds. */
const linkFor = async (email: string): Promise<string> => {
  const response = await authBrowser(auth).post('/sign-in/magic-link', { email, callbackURL: '/' });
  expect(response.status).toBe(200);
  const sent = vi
    .mocked(sendMagicLinkEmail)
    .mock.calls.find(([message]) => message.email === email);
  return sent?.[0].url ?? '';
};

const idOf = async (name: string): Promise<string> => {
  const [id = ''] = await findRowIds('user', { email: emailOf(name) });
  return id;
};

beforeAll(async () => {
  stubAuthEnv();
  await ensureUniqueIndex('user', ['email'], 'User_email_key');
  await ensureUniqueIndex('session', ['token'], 'Session_token_key');
  memberId = await seed('user', { email: emailOf('member'), emailVerified: false });
  ({ auth } = await import('./auth'));
});

beforeEach(() => {
  stubAuthEnv();
  consentCookie.value = '';
});

afterAll(async () => {
  const users = await findRowIds('user', { email: { startsWith: prefix } });
  await deleteRows('session', { userId: users });
  await deleteRows('user', { id: users });
  await removeSeeded();
});

describe('magic-link sign-in (Docker Mongo contract)', () => {
  it('signs a known user in, and marks their email proved', async () => {
    const browser = authBrowser(auth);

    const landed = await browser.get(await linkFor(emailOf('member')));

    expect(landed.headers.get('location')).toBe(`${AUTH_ORIGIN}/`);
    expect(await browser.session()).toMatchObject({
      user: { id: memberId, email: emailOf('member'), emailVerified: true },
      session: { userId: memberId },
    });
    expect(await readRow('user', memberId, ['emailVerified'])).toEqual({ emailVerified: true });
  });

  it('lets one request at a time prove an email, by a value only one can reserve', async () => {
    const { internalAdapter } = await auth.$context;
    const identifier = `${prefix}-lock`;
    const reserve = async (): Promise<boolean> =>
      internalAdapter.reserveVerificationValue({ identifier, value: 'v', expiresAt: soon });

    expect([await reserve(), await reserve()]).toEqual([true, false]);

    await internalAdapter.deleteVerificationByIdentifier(identifier);
    expect(await reserve()).toBe(true);
    await internalAdapter.deleteVerificationByIdentifier(identifier);
  });

  it('makes a user for an unknown email, with a username and the default fields', async () => {
    const browser = authBrowser(auth);

    await browser.get(await linkFor(emailOf('new')));

    const id = await idOf('new');
    expect((await browser.session())?.user.id).toBe(id);
    const fields = [
      'role',
      'banned',
      'emailVerified',
      'termsAndConditions',
      'termsAcceptedAt',
      'allowSmsNotifications',
      'allowEmailNotifications',
    ] as const;
    expect(await readRow('user', id, fields)).toEqual({
      role: 'user',
      banned: false,
      emailVerified: true,
      termsAndConditions: false,
      termsAcceptedAt: null,
      allowSmsNotifications: false,
      allowEmailNotifications: false,
    });
    const stored = await readDocument('user', id);
    expect(stored?.username).toMatch(/\w+/);
    expect(stored?.createdAt).toBeInstanceOf(Date);
    expect(stored?.updatedAt).toBeInstanceOf(Date);
  });

  it('stores what a new user agreed to on the signup card', async () => {
    const at = new Date('2026-12-01T10:00:00.000Z');
    consentCookie.value = JSON.stringify({ t: at.toISOString(), sms: true, email: true });

    const browser = authBrowser(auth);
    await browser.get(await linkFor(emailOf('agreed')));

    const fields = [
      'termsAcceptedAt',
      'termsAndConditions',
      'allowSmsNotifications',
      'allowEmailNotifications',
    ] as const;
    expect(await readRow('user', await idOf('agreed'), fields)).toEqual({
      termsAcceptedAt: at,
      termsAndConditions: true,
      allowSmsNotifications: true,
      allowEmailNotifications: true,
    });
    // The profile form fills its toggles from the session, and saves them back.
    expect(await browser.session()).toMatchObject({
      user: { allowSmsNotifications: true, allowEmailNotifications: true },
    });
  });

  it('is spent once used, even by two clicks at once', async () => {
    const link = await linkFor(emailOf('twice'));
    const browsers = [authBrowser(auth), authBrowser(auth)];

    const landed = await Promise.all(browsers.map(async (browser) => browser.get(link)));

    expect(landed.map(({ headers }) => headers.get('location')).sort()).toEqual([
      `${AUTH_ORIGIN}/`,
      EXPIRED,
    ]);
    expect(await countRows('session', { userId: await idOf('twice') })).toBe(1);
  });

  it('refuses a link nobody was sent', async () => {
    const landed = await authBrowser(auth).get('/magic-link/verify?token=made-up&callbackURL=/');

    expect(landed.headers.get('location')).toBe(EXPIRED);
  });
});
