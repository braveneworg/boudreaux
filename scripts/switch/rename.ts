/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Renames each collection from the name Prisma gave it to its new one, or
 * back with --back (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md). A dry run unless
 * given --apply. Refuses, renaming nothing, while any collection holds
 * documents under both names. Safe to run twice. Prints names and counts only.
 *
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:rename [--apply]
 *        DATABASE_URL='mongodb://…/<database>' pnpm run switch:reverse [--apply]
 */
import { pathToFileURL } from 'node:url';

import { runRenames } from './renames';
import { withDatabase } from '../database/with-database';

const KNOWN = new Set(['--apply', '--back']);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const unknown = args.find((arg) => !KNOWN.has(arg));
  if (unknown !== undefined) {
    console.error(`Unknown argument: ${unknown} (expected --apply and/or --back)`);
    process.exitCode = 1;
  } else {
    withDatabase(async (db) => {
      const { lines, failed } = await runRenames(
        db,
        args.includes('--back') ? 'back' : 'forward',
        args.includes('--apply')
      );
      console.info(lines.join('\n'));
      if (failed) process.exitCode = 1;
    }).catch((error: unknown) => {
      console.error(
        'The collections could not be renamed:',
        error instanceof Error ? error.message : error
      );
      process.exitCode = 1;
    });
  }
}
