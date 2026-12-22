/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { dataConnection } from '@/lib/mongoose';

interface DatabaseHealthResult {
  healthy: boolean;
  /** Round trip of the ping in ms; only present when healthy. */
  latency?: number;
  error?: string;
}

const ping = async (): Promise<void> => {
  const { db } = await dataConnection().asPromise();
  if (!db) throw new Error('The database connection was closed');
  await db.command({ ping: 1 });
};

/** Ask the database whether it answers, on the connection the application uses. */
export const checkDatabaseHealth = async (): Promise<DatabaseHealthResult> => {
  const start = Date.now();
  try {
    await ping();
    return { healthy: true, latency: Date.now() - start };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : 'Unknown database error',
    };
  }
};
