/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { authBrowser, stubAuthEnv, type AuthBrowser } from '@/test-utils/auth-browser';
import {
  countRows,
  deleteRows,
  ensureUniqueIndex,
  findRows,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import { FAKE_PROVIDER_ENV, providersSay, signInWith } from '@/test-utils/fake-oauth-providers';

import type { auth as AuthInstance } from './auth';

// Contract: a session already stored signs its holder in, and a ban ends and refuses sessions, through the real better-auth
// instance on a real MongoDB. Runs only under `pnpm run test:db`.

vi.unmock('@/lib/auth');
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, delete: () => undefined, set: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));

const DAY_MS = 24 * 60 * 60 * 1000;
const prefix = `contract-${randomUUID()}`;
const { seed, removeSeeded } = sampleSeeder(`${prefix}:`);
const ids = new Map<string, string>();
const idOf = (name: string): string => ids.get(name) ?? '';
const tokenOf = (name: string): string => `${prefix}-token-${name}`;
const emailOf = (name: string): string => `${prefix}-${name}@example.com`;
const inDays = (days: number): Date => new Date(Date.now() + days * DAY_MS);

let auth: typeof AuthInstance;

/** Seed a user who holds a session. */
const seedHolder = async (
  name: string,
  { expiresAt, ...user }: { expiresAt: Date; role?: string; banned?: boolean }
): Promise<void> => {
  const userId = await seed('user', { email: emailOf(name), emailVerified: true, ...user });
  ids.set(name, userId);
  await seed('session', { token: tokenOf(name), userId, expiresAt, impersonatedBy: null });
};

/** The browser of a user whose session was stored before this process started. */
const browserOf = (name: string): AuthBrowser => {
  const browser = authBrowser(auth);
  browser.holdSession(tokenOf(name));
  return browser;
};

const signInAs = async (name: string): Promise<string> => {
  providersSay({ accountId: `${prefix}-${name}`, email: emailOf(name), name });
  return signInWith(authBrowser(auth), 'google');
};

beforeAll(async () => {
  stubAuthEnv(FAKE_PROVIDER_ENV);
  await ensureUniqueIndex('user', ['email'], 'User_email_key');
  await ensureUniqueIndex('session', ['token'], 'Session_token_key');
  await seedHolder('fresh', { expiresAt: inDays(6.9) });
  await seedHolder('stale', { expiresAt: inDays(3) });
  await seedHolder('expired', { expiresAt: inDays(-1) });
  await seedHolder('leaving', { expiresAt: inDays(6.9) });
  await seedHolder('admin', { expiresAt: inDays(6.9), role: 'admin' });
  await seedHolder('plain', { expiresAt: inDays(6.9) });
  await seedHolder('troll', { expiresAt: inDays(6.9) });
  await seedHolder('barred', { expiresAt: inDays(-1), banned: true });
  await seedHolder('forgiven', { expiresAt: inDays(6.9), banned: true });
  await seedHolder('evader', { expiresAt: inDays(-1) });
  await seed('bannedIdentity', { email: emailOf('evader'), userId: null });
  ({ auth } = await import('./auth'));
});

beforeEach(() => stubAuthEnv(FAKE_PROVIDER_ENV));

afterAll(async () => {
  await deleteRows('session', { userId: [...ids.values()] });
  await deleteRows('account', { userId: [...ids.values()] });
  await removeSeeded();
});

describe('a stored session (Docker Mongo contract)', () => {
  it('still signs its holder in', async () => {
    expect(await browserOf('fresh').session()).toMatchObject({
      user: { id: idOf('fresh'), email: emailOf('fresh'), role: 'user', emailVerified: true },
      session: { userId: idOf('fresh'), token: tokenOf('fresh') },
    });
  });

  it('is kept a week longer when it is used after a day', async () => {
    expect((await browserOf('stale').session())?.user.id).toBe(idOf('stale'));

    const [stored] = await findRows('session', { token: tokenOf('stale') }, ['expiresAt']);
    expect(stored?.expiresAt.getTime()).toBeGreaterThan(inDays(6.9).getTime());
  });

  it('signs nobody in once it has expired', async () => {
    expect(await browserOf('expired').session()).toBeNull();
  });

  it('is deleted when its holder signs out', async () => {
    const browser = browserOf('leaving');

    expect((await browser.post('/sign-out')).status).toBe(200);

    expect(await countRows('session', { token: tokenOf('leaving') })).toBe(0);
    expect(await browser.session()).toBeNull();
  });
});

describe('a ban (Docker Mongo contract)', () => {
  it('ends the user’s sessions, and keeps the reason', async () => {
    const reason = { userId: idOf('troll'), banReason: 'Spam' };

    expect((await browserOf('admin').post('/admin/ban-user', reason)).status).toBe(200);

    expect(await browserOf('troll').session()).toBeNull();
    expect(await countRows('session', { userId: idOf('troll') })).toBe(0);
    expect(await readRow('user', idOf('troll'), ['banned', 'banReason'])).toEqual({
      banned: true,
      banReason: 'Spam',
    });
  });

  it('refuses the user a new session', async () => {
    expect(await signInAs('barred')).toContain('error=');
    expect(await countRows('session', { userId: idOf('barred') })).toBe(1);
  });

  it('is lifted by an admin, and the user signs in again', async () => {
    const lifted = await browserOf('admin').post('/admin/unban-user', { userId: idOf('forgiven') });

    expect(lifted.status).toBe(200);
    expect(await signInAs('forgiven')).toBe('/');
    expect(await readRow('user', idOf('forgiven'), ['banned', 'banReason'])).toEqual({
      banned: false,
      banReason: null,
    });
  });

  it('cannot be given by someone who is not an admin', async () => {
    const refused = await browserOf('plain').post('/admin/ban-user', { userId: idOf('fresh') });

    expect(refused.status).toBe(403);
    expect(await readRow('user', idOf('fresh'), ['banned'])).toEqual({ banned: false });
  });

  it('of an email refuses its holder a session', async () => {
    expect(await signInAs('evader')).toContain('error=');
    expect(await countRows('session', { userId: idOf('evader') })).toBe(1);
  });
});
