/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Seeds the database at `DATABASE_URL` for development: the admins named by
 * the environment, artists, banners, sample formats and videos. With
 * `NODE_ENV=production` it stores the admins only.
 *
 * Usage: DATABASE_URL='mongodb://localhost:27018/…' pnpm run seed [--drop-database]
 * Try it only against the Docker Mongo (root AGENTS.md, hard constraint 1).
 *
 * It runs under plain `tsx`, so nothing it imports may import `server-only`;
 * `seed.spec.ts` checks that.
 */
import dotenv from 'dotenv';

import { seedAdmins } from './admins';
import { seedDevelopment } from './development';
import { openDatabase } from '../database/open-database';

const main = async (): Promise<void> => {
  // Values already in the environment win, so a `DATABASE_URL` on the command does too.
  dotenv.config({ quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const isProduction = process.env.NODE_ENV === 'production';
  const dropsFirst = process.argv.includes('--drop-database');
  if (dropsFirst && isProduction) {
    throw new Error('A production database is never dropped');
  }

  const database = openDatabase(url);
  try {
    if (dropsFirst) {
      await (await database.connection()).dropDatabase();
      console.info('✅ Database dropped.');
    }
    const adminUserId = await seedAdmins(database, process.env);
    if (!isProduction) await seedDevelopment(database, adminUserId);
    console.info('✅ Database seeded.');
  } finally {
    await database.close();
  }
};

main().catch((error: unknown) => {
  console.error('❌ Seed failed:', error);
  process.exitCode = 1;
});
