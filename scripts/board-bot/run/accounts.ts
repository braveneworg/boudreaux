/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { busyMoment, type Span } from '../plan/calendar';
import { BOTS, BOT_ADDRESS_ENDING, botsWith } from '../plan/cast';
import { accountsBy } from '../plan/topics';

import type { ToolDatabase } from '../../database/open-database';
import type { SeededRandom } from '../plan/random';

/** The bots' accounts, whoever else is in the database. */
export const ALL_BOTS = {
  email: { $regex: `${BOT_ADDRESS_ENDING.replaceAll('.', String.raw`\.`)}$` },
} as const;

/** The user ids of the bots that have an account. */
export const readBotIds = async (database: ToolDatabase): Promise<string[]> =>
  (await database.find('user', ALL_BOTS)).map(({ id }) => id);

/** The year the accounts are dated in, and what draws the dates. */
interface Dating {
  span: Span;
  random: SeededRandom;
}

/** Stores the accounts that are missing, dated in the first days of the year the run fills. */
export const createAccounts = async (
  database: ToolDatabase,
  { span, random }: Dating
): Promise<void> => {
  const there = new Set((await database.find('user', ALL_BOTS)).map(({ email }) => email));
  const missing = BOTS.filter(({ email }) => !there.has(email));
  if (missing.length === 0) return;

  await database.createMany(
    'user',
    missing.map(({ username, email }) => {
      const at = busyMoment({ from: span.from, to: accountsBy(span) }, random);
      return {
        username,
        email,
        name: username,
        role: 'user',
        emailVerified: true,
        termsAndConditions: true,
        termsAcceptedAt: at,
        createdAt: at,
      };
    })
  );
};

/** Makes the admin among the bots one. No page can: every other role is given on the board. */
export const makeAdmin = async (database: ToolDatabase): Promise<void> => {
  const emails = botsWith('admin').map(({ email }) => email);
  await database.update('user', { email: { $in: emails } }, { role: 'admin' });
};

/**
 * Leaves no way in behind: every bot is signed out, and none is an admin
 * or a moderator any more. The super users stay super users, which lets
 * nobody in. Safe to call twice, and with no bots at all.
 */
export const endRun = async (database: ToolDatabase): Promise<void> => {
  const userIds = await readBotIds(database);
  if (userIds.length === 0) return;

  await database.update('user', ALL_BOTS, { role: 'user' });
  await database.update('boardMember', { userId: { $in: userIds } }, { role: 'MEMBER' });
  await database.remove('session', { userId: { $in: userIds } });
};
