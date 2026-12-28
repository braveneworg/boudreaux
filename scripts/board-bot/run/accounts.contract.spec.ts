/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { yearBefore } from '../plan/calendar';
import { BOTS } from '../plan/cast';
import { seededRandom } from '../plan/random';
import { accountsBy } from '../plan/topics';
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { createAccounts, endRun, makeAdmin } from './accounts';

import type { ToolDatabase } from '../../database/open-database';

const SPAN = yearBefore(new Date('2026-12-27T18:00:00Z'));
const ADMIN = 'label-desk-bot';
const MODERATOR = 'sound-check-bot';
const SUPER = 'tape-op-bot';

const database: ToolDatabase = openOwnDatabase();
const roleOf = async (username: string): Promise<string | null | undefined> =>
  (await database.get('user', { username })).role;
const idOf = async (username: string): Promise<string> =>
  (await database.get('user', { username })).id;

/** What a run leaves half done: roles given and everyone signed in. */
const midRun = async (): Promise<void> => {
  await createAccounts(database, { span: SPAN, random: seededRandom('accounts') });
  await makeAdmin(database);
  await database.purge('boardMember', {
    userId: { $in: await Promise.all(BOTS.map((bot) => idOf(bot.username))) },
  });
  await database.create('boardMember', { userId: await idOf(MODERATOR), role: 'MODERATOR' });
  await database.create('boardMember', {
    userId: await idOf(SUPER),
    attachAllowedAt: new Date(),
    attachExemptAt: new Date(),
  });
};

afterAll(() => dropOwnDatabase(database));

describe('the bots’ accounts (Docker Mongo contract)', () => {
  it('are made once, however often a run starts, in the first days of the year', async () => {
    await midRun();
    await createAccounts(database, { span: SPAN, random: seededRandom('again') });

    const users = await database.find('user', { email: { $regex: '@board-bot.invalid$' } });

    expect(users).toHaveLength(44);
    expect(users.filter(({ createdAt }) => createdAt > accountsBy(SPAN))).toEqual([]);
    expect(users.filter(({ emailVerified }) => emailVerified !== true)).toEqual([]);
  });

  it('have one admin during a run, and none after it', async () => {
    await midRun();
    const during = await roleOf(ADMIN);

    await endRun(database);

    expect([during, await roleOf(ADMIN)]).toEqual(['admin', 'user']);
  });

  it('give up moderating, and keep attaching freely', async () => {
    await midRun();

    await endRun(database);

    const moderator = await database.get('boardMember', { userId: await idOf(MODERATOR) });
    const superUser = await database.get('boardMember', { userId: await idOf(SUPER) });
    expect(moderator.role).toBe('MEMBER');
    expect(superUser.attachExemptAt).toBeInstanceOf(Date);
  });

  it('are signed out, and nobody else is', async () => {
    await midRun();
    const member = await database.create('user', { username: 'm', email: 'm@example.com' });
    const expiresAt = new Date('2030-01-01T00:00:00Z');
    await database.create('session', { token: 'a', userId: await idOf(ADMIN), expiresAt });
    await database.create('session', { token: 'b', userId: member.id, expiresAt });

    await endRun(database);

    const left = await database.find('session', { expiresAt });
    expect(left.map(({ token }) => token)).toEqual(['b']);
  });
});
