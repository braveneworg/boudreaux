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
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:count [--save <path>]
 *
 * --save writes the report as JSON (names and counts only) for switch:verify.
 */
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import { readCountReport } from './count-reads';
import { formatCountReport } from './count-report';
import { withDatabase } from '../database/with-database';

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const saveTo = args.at(0) === '--save' && args.length === 2 ? args.at(1) : undefined;
  if (args.length > 0 && saveTo === undefined) {
    console.error(`Unknown arguments: ${args.join(' ')} (expected nothing, or --save <path>)`);
    process.exitCode = 1;
  } else {
    withDatabase(async (db) => {
      const report = await readCountReport(db);
      console.info(formatCountReport(report).join('\n'));
      if (saveTo !== undefined) {
        await writeFile(saveTo, JSON.stringify(report, null, 2), { flag: 'wx' });
        console.info(`Saved to ${saveTo}, for switch:verify --before.`);
      }
    }).catch((error: unknown) => {
      console.error(
        'The database could not be counted:',
        error instanceof Error ? error.message : error
      );
      process.exitCode = 1;
    });
  }
}
