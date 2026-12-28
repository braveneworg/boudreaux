/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, readDocument, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { UserRepository } from './user-repository';

// Contract: what each user write stores on a real MongoDB, and that what it
// answers is what the next read answers. Each case has a user of its own.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const AT = new Date('2026-01-01T00:00:00.000Z');

const emailOf = (name: string): string => `${prefix}${name}@example.com`;

/** A user of a case's own, last written long ago, with an account and a session. */
const userOfItsOwn = async (fields: object = {}): Promise<string> => {
  const userId = await seed('user', { createdAt: LONG_AGO, updatedAt: LONG_AGO, ...fields });
  await seed('account', { userId });
  await seed('session', { userId });
  return userId;
};

afterAll(async () => {
  await deleteRows('user', { email: { startsWith: `${prefix}made:` } });
  await removeSeeded();
});

describe('UserRepository writes (Docker Mongo contract)', () => {
  it('stores a new user with the defaults, and answers what the next read does', async () => {
    const created = await UserRepository.create({
      email: emailOf('made:new'),
      emailVerified: false,
      termsAcceptedAt: AT,
      name: null,
      image: null,
      username: `${prefix}made:new`,
      allowSmsNotifications: true,
    });

    expect(created).toMatchObject({
      email: emailOf('made:new'),
      name: null,
      username: `${prefix}made:new`,
      termsAcceptedAt: AT,
      termsAndConditions: false,
      role: 'user',
      banned: false,
      allowSmsNotifications: true,
      allowEmailNotifications: false,
      uploadAgreementVersion: null,
      accounts: [],
      sessions: [],
    });
    expect(await UserRepository.findById(created.id)).toEqual(created);
  });

  it('leaves a field it was not given out of the stored user, and writes a null it was', async () => {
    const { id } = await UserRepository.create({ email: emailOf('made:fields'), name: null });
    const stored = Object.keys((await readDocument('user', id)) ?? {});

    expect([stored.includes('name'), stored.includes('phone')]).toEqual([true, false]);
  });

  it('refuses an email another user has as a duplicate', async () => {
    const email = emailOf('taken');
    await seed('user', { email });

    await expect(UserRepository.create({ email })).rejects.toMatchObject({
      name: 'DataError',
      code: 'DUPLICATE',
    });
  });

  it.each([
    [
      'username',
      (id: string) => UserRepository.updateUsername(id, `${prefix}renamed`),
      { username: `${prefix}renamed` },
    ],
    [
      'email and keeps the prior one',
      (id: string) => UserRepository.updateEmail(id, emailOf('moved'), 'old@example.com'),
      {
        email: emailOf('moved'),
        previousEmail: 'old@example.com',
        allowEmailNotifications: true,
      },
    ],
    [
      'email and the email opt-in',
      (id: string) => UserRepository.updateEmail(id, emailOf('moved2'), 'old@example.com', false),
      { email: emailOf('moved2'), allowEmailNotifications: false },
    ],
    [
      'profile, leaving a field it was not given',
      (id: string) =>
        UserRepository.updateProfile(id, { name: 'New Name', city: 'Oakland', phone: undefined }),
      { name: 'New Name', city: 'Oakland', phone: '+15550001111', allowEmailNotifications: true },
    ],
  ])('updates the %s, moves the update stamp and answers the user', async (_, write, expected) => {
    const id = await userOfItsOwn({ phone: '+15550001111', allowEmailNotifications: true });

    const updated = await write(id);

    expect(updated).toMatchObject({ id, createdAt: LONG_AGO, ...expected });
    expect(updated.updatedAt > LONG_AGO).toBe(true);
    expect([updated.accounts.length, updated.sessions.length]).toEqual([1, 1]);
    expect(await UserRepository.findById(id)).toEqual(updated);
  });

  it('records the upload agreement a user accepted, and when', async () => {
    const id = await userOfItsOwn();

    expect(await UserRepository.acceptUploadAgreement(id, 2, AT)).toBeUndefined();
    const stored = await readRow('user', id, [
      'uploadAgreementVersion',
      'uploadAgreementAt',
      'updatedAt',
    ]);

    expect(stored).toEqual({
      uploadAgreementVersion: 2,
      uploadAgreementAt: AT,
      updatedAt: expect.any(Date),
    });
    expect(stored.updatedAt > LONG_AGO).toBe(true);
  });

  it.each([
    ['who was never banned', { banned: undefined }],
    ['whose ban was lifted', { banned: false }],
  ])('makes a user %s an admin', async (_, fields) => {
    const id = await userOfItsOwn(fields);

    expect(await UserRepository.grantAdminRole(id)).toBeUndefined();

    expect(await readRow('user', id, ['role'])).toEqual({ role: 'admin' });
  });

  it('refuses to make a banned user an admin, and leaves their role', async () => {
    const id = await userOfItsOwn({ banned: true });

    await expect(UserRepository.grantAdminRole(id)).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });
    expect(await readRow('user', id, ['role'])).toEqual({ role: 'user' });
  });

  it.each([
    ['grantAdminRole', () => UserRepository.grantAdminRole(ABSENT)],
    ['updateUsername', () => UserRepository.updateUsername(ABSENT, `${prefix}x`)],
    ['updateEmail', () => UserRepository.updateEmail(ABSENT, emailOf('x'), 'old@example.com')],
    ['updateProfile', () => UserRepository.updateProfile(ABSENT, { name: 'x' })],
    ['acceptUploadAgreement', () => UserRepository.acceptUploadAgreement(ABSENT, 1, AT)],
  ])('rejects %s of a user who is not stored as not found', async (_, write) => {
    await expect(write()).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
  });
});
