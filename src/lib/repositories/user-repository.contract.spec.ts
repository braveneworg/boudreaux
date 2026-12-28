/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { UserRepository } from './user-repository';

// Contract: what each user read answers on a real MongoDB. A whole user comes
// with its accounts and sessions; a narrow read answers its own fields and no
// others. The writes are in `user-writes.contract.spec.ts`. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');
const FAN = {
  email: `${prefix}fan@example.com`,
  username: `${prefix}fan`,
};

const ids = { fan: '', bare: '', admin: '', reachable: '', optedOut: '', noPhone: '' };
let accountId = '';
let sessionId = '';

/** The rows of a listing that this spec stored. */
const ofMine = <T extends { id: string }>(rows: T[]): T[] => {
  const mine = new Set(Object.values(ids));
  return rows.filter(({ id }) => mine.has(id));
};

beforeAll(async () => {
  ids.fan = await seed('user', {
    ...FAN,
    name: 'A Fan',
    phone: '+15550001111',
    uploadAgreementVersion: 3,
    uploadAgreementAt: AT,
    createdAt: AT,
    updatedAt: AT,
  });
  accountId = await seed('account', { userId: ids.fan, createdAt: AT, updatedAt: AT });
  sessionId = await seed('session', {
    userId: ids.fan,
    impersonatedBy: undefined,
    createdAt: AT,
    updatedAt: AT,
  });
  ids.bare = await seed('user', { username: undefined });
  ids.admin = await seed('user', { role: 'admin', phone: null, allowSmsNotifications: true });
  ids.reachable = await seed('user', { phone: '+15550002222', allowSmsNotifications: true });
  ids.optedOut = await seed('user', { phone: '+15550003333', allowSmsNotifications: false });
  ids.noPhone = await seed('user', { phone: '', allowSmsNotifications: true });
});

afterAll(removeSeeded);

describe('UserRepository reads (Docker Mongo contract)', () => {
  it.each([
    ['id', () => UserRepository.findById(ids.fan)],
    ['email', () => UserRepository.findByEmail(FAN.email)],
  ])('answers a whole user by %s, with its accounts and sessions', async (_by, read) => {
    const user = await read();

    expect(user).toEqual({
      id: ids.fan,
      ...FAN,
      name: 'A Fan',
      emailVerified: false,
      previousEmail: null,
      image: null,
      termsAndConditions: false,
      termsAcceptedAt: null,
      role: 'user',
      banned: false,
      banReason: null,
      banExpires: null,
      firstName: null,
      lastName: null,
      phone: '+15550001111',
      addressLine1: null,
      addressLine2: null,
      city: null,
      state: null,
      zipCode: null,
      country: null,
      allowSmsNotifications: false,
      allowEmailNotifications: false,
      uploadAgreementAt: AT,
      uploadAgreementVersion: 3,
      createdAt: AT,
      updatedAt: AT,
      accounts: [
        {
          id: accountId,
          userId: ids.fan,
          providerId: 'google',
          accountId: expect.stringContaining(prefix),
          accessToken: null,
          refreshToken: null,
          idToken: null,
          accessTokenExpiresAt: null,
          refreshTokenExpiresAt: null,
          scope: null,
          password: null,
          createdAt: AT,
          updatedAt: AT,
        },
      ],
      sessions: [
        {
          id: sessionId,
          token: expect.stringContaining(prefix),
          userId: ids.fan,
          expiresAt: AT,
          ipAddress: null,
          userAgent: null,
          impersonatedBy: null,
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
  });

  it('answers no accounts and no sessions for a user who has none', async () => {
    expect(await UserRepository.findById(ids.bare)).toMatchObject({
      username: null,
      accounts: [],
      sessions: [],
    });
  });

  it('answers null from each lookup that matches nobody', async () => {
    const nobody = `${prefix}nobody`;

    expect([
      await UserRepository.findById(ABSENT),
      await UserRepository.findByEmail(nobody),
      await UserRepository.findIdByEmail(nobody),
      await UserRepository.findEmailById(ABSENT),
      await UserRepository.findByUsername(nobody),
      await UserRepository.findRoleByUsername(nobody),
      await UserRepository.findRoleById(ABSENT),
      await UserRepository.findUploadAgreementVersion(ABSENT),
    ]).toEqual([null, null, null, null, null, null, null, null]);
  });

  it('matches an email and a username by their case', async () => {
    expect([
      await UserRepository.findIdByEmail(FAN.email.toUpperCase()),
      await UserRepository.findByUsername(FAN.username.toUpperCase()),
    ]).toEqual([null, null]);
  });

  it('answers only the named fields from each narrow read', async () => {
    expect({
      id: await UserRepository.findIdByEmail(FAN.email),
      email: await UserRepository.findEmailById(ids.fan),
      contact: await UserRepository.findByUsername(FAN.username),
      role: await UserRepository.findRoleByUsername(FAN.username),
      roleById: await UserRepository.findRoleById(ids.admin),
      agreement: await UserRepository.findUploadAgreementVersion(ids.fan),
      noAgreement: await UserRepository.findUploadAgreementVersion(ids.bare),
    }).toEqual({
      id: { id: ids.fan },
      email: { email: FAN.email },
      contact: { id: ids.fan, ...FAN },
      role: { id: ids.fan, username: FAN.username, role: 'user', banned: false },
      roleById: { id: ids.admin, username: expect.any(String), role: 'admin', banned: false },
      agreement: 3,
      noAgreement: null,
    });
  });

  it('answers the username of each named user who is stored', async () => {
    const found = await UserRepository.findUsernamesByIds([ids.fan, ids.bare, ABSENT]);

    expect(new Map(found.map(({ id, ...rest }) => [id, rest]))).toEqual(
      new Map([
        [ids.fan, { username: FAN.username }],
        [ids.bare, { username: null }],
      ])
    );
  });

  it('lists the admins, with how to reach them', async () => {
    const { email, username } = await readRow('user', ids.admin, ['email', 'username']);

    expect(ofMine(await UserRepository.findAdmins())).toEqual([
      { id: ids.admin, email, username, phone: null, allowSmsNotifications: true },
    ]);
  });

  it('lists for SMS only those who opted in and have a phone number', async () => {
    expect(ofMine(await UserRepository.findSmsOptedInUsers())).toEqual([
      { id: ids.reachable, phone: '+15550002222' },
    ]);
  });

  it('counts at least the user it stored who is reachable by SMS', async () => {
    expect(await UserRepository.countSmsOptedIn()).toBeGreaterThanOrEqual(1);
  });

  it('rejects a malformed id as invalid', async () => {
    await expect(UserRepository.findById('not-an-id')).rejects.toMatchObject({
      name: 'DataError',
      code: 'VALIDATION',
    });
  });
});
