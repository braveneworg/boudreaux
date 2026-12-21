/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { MongoClient, type Db } from 'mongodb';

/**
 * Run `task` on the database `DATABASE_URL` names, through the plain driver,
 * and close the connection after it. For scripts about the collections
 * themselves; one about rows uses `open-database.ts`.
 */
export const withDatabase = async (task: (db: Db) => Promise<void>): Promise<void> => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = new MongoClient(url);
  try {
    await task(client.db());
  } finally {
    await client.close();
  }
};
