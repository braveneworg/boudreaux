/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ToolDatabase } from '../database/open-database';

type Environment = Readonly<Record<string, string | undefined>>;

/** The admins the environment names: `ADMIN_EMAIL`, `SECONDARY_ADMIN_EMAIL` and so on. */
const PREFIXES = ['ADMIN', 'SECONDARY_ADMIN', 'TERTIARY_ADMIN'];

type Admin = Record<'firstName' | 'lastName' | 'email' | 'phone', string>;

const adminFrom = (environment: Environment, prefix: string): Admin => {
  const values = new Map(Object.entries(environment));
  const names = ['FIRST_NAME', 'LAST_NAME', 'EMAIL', 'PHONE'].map((field) => `${prefix}_${field}`);
  const [firstName, lastName, email, phone] = names.map((name) => values.get(name));
  if (!firstName || !lastName || !email || !phone) {
    throw new Error(`Check that these environment variables are set: ${names.join(', ')}`);
  }
  return { firstName, lastName, email, phone };
};

/**
 * Store each admin the environment names, unless a user has the email, and
 * answer the id of an admin.
 *
 * @throws When a variable is missing, before anything is stored.
 */
export const seedAdmins = async (
  database: ToolDatabase,
  environment: Environment
): Promise<string> => {
  const admins = PREFIXES.map((prefix) => adminFrom(environment, prefix));
  for (const admin of admins) {
    if ((await database.count('user', { email: admin.email })) > 0) {
      console.info('ℹ️ An admin user already exists.');
      continue;
    }
    await database.create('user', {
      ...admin,
      name: 'Admin',
      role: 'admin',
      emailVerified: true,
    });
    console.info('✅ An admin user was created.');
  }
  return (await database.get('user', { role: 'admin' })).id;
};
