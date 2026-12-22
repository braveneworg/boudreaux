/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { authBrowser, stubAuthEnv } from '@/test-utils/auth-browser';
import { deleteRows, findRowIds, readDocuments } from '@/test-utils/contract-db/contract-database';
import { FAKE_PROVIDER_ENV, providersSay, signInWith } from '@/test-utils/fake-oauth-providers';

import type { Document } from 'mongodb';

// Contract: what better-auth stores for someone new, field by field, with its
// BSON types: the ids as ObjectIds, the defaults written out, and nothing where
// nothing was given. Every other reader of these rows counts on it. Runs only
// under `pnpm run test:db`.

vi.unmock('@/lib/auth');
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, delete: () => undefined, set: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock('@/lib/email/send-magic-link-email', () => ({ sendMagicLinkEmail: vi.fn() }));

const prefix = `contract-${randomUUID()}`;
const email = `${prefix}@example.com`;
let userId = '';

/** A stored value's BSON type; a flag's value too, as each one here is a default. */
const describeValue = (value: unknown): string => {
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Date) return 'Date';
  if (typeof value === 'object' && value !== null && '_bsontype' in value) {
    return String(value._bsontype);
  }
  return value === null ? 'null' : typeof value;
};

const describeOnly = (documents: Document[]): Array<Record<string, string>> =>
  documents.map((document) =>
    Object.fromEntries(
      Object.entries(document).map(([field, value]) => [field, describeValue(value)])
    )
  );

beforeAll(async () => {
  stubAuthEnv(FAKE_PROVIDER_ENV);
  const { auth } = await import('./auth');
  providersSay({ accountId: prefix, email, name: 'Someone new' });
  await signInWith(authBrowser(auth), 'google');
  [userId = ''] = await findRowIds('user', { email });
});

afterAll(async () => {
  await deleteRows('session', { userId });
  await deleteRows('account', { userId });
  await deleteRows('user', { id: userId });
});

describe('what a first sign-in stores (Docker Mongo contract)', () => {
  it('stores the user with every default written out', async () => {
    expect(describeOnly(await readDocuments('user', { email }))).toEqual([
      {
        _id: 'ObjectId',
        name: 'string',
        email: 'string',
        emailVerified: 'true',
        termsAndConditions: 'false',
        username: 'string',
        role: 'string',
        banned: 'false',
        allowSmsNotifications: 'false',
        allowEmailNotifications: 'false',
        createdAt: 'Date',
        updatedAt: 'Date',
      },
    ]);
  });

  it('stores the account under the user', async () => {
    expect(describeOnly(await readDocuments('account', { userId }))).toEqual([
      {
        _id: 'ObjectId',
        userId: 'ObjectId',
        providerId: 'string',
        accountId: 'string',
        accessToken: 'string',
        refreshToken: 'string',
        idToken: 'string',
        accessTokenExpiresAt: 'Date',
        scope: 'string',
        createdAt: 'Date',
        updatedAt: 'Date',
      },
    ]);
  });

  it('stores the session under the user', async () => {
    expect(describeOnly(await readDocuments('session', { userId }))).toEqual([
      {
        _id: 'ObjectId',
        token: 'string',
        userId: 'ObjectId',
        expiresAt: 'Date',
        ipAddress: 'string',
        userAgent: 'string',
        createdAt: 'Date',
        updatedAt: 'Date',
      },
    ]);
  });
});
