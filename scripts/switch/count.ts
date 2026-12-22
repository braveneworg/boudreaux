/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Prints what the switch to Mongoose will change (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md): documents per old
 * and new name, rows whose parent is not stored, fields no schema names, the
 * retired and the left-alone collections. Counts and names only, never a
 * value. It only reads. The owner approves its output before the switch.
 *
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:count
 */
import { pathToFileURL } from 'node:url';

import { readCountReport } from './count-reads';
import { formatCountReport } from './count-report';
import { withDatabase } from '../database/with-database';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  withDatabase(async (db) => {
    console.info(formatCountReport(await readCountReport(db)).join('\n'));
  }).catch((error: unknown) => {
    console.error(
      'The database could not be counted:',
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  });
}
