/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Removes what the switch leaves behind (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md): orphaned rows and
 * those below them, links to parents that are not stored, fields no schema
 * names, and the retired collections nothing links to. Orphaned purchases
 * and the chat's and submissions' collections are never touched. Everything
 * removed is first written to --file, outside the repository; with
 * `restore-removed` it is put back. Dry runs unless given --apply. Prints
 * counts only.
 *
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:clean-up [--apply --file <path>]
 *        DATABASE_URL='mongodb://…/<database>' pnpm run switch:restore-removed --file <path> [--apply]
 */
import { fileURLToPath, pathToFileURL } from 'node:url';

import { applyRemovals, restoreRemoved, type CleanupCounts } from './cleanup-apply';
import { planCleanup } from './cleanup-plan';
import { summarizeCleanup } from './cleanup-report';
import { readRemovedFile, writeRemovedFile } from './removed-file';
import { withDatabase } from '../database/with-database';

import type { Db } from 'mongodb';

const REPOSITORY = fileURLToPath(new URL('../../', import.meta.url));

interface Options {
  restore: boolean;
  apply: boolean;
  file: string | null;
}

/** The options, or why they are refused. */
const parseOptions = (args: readonly string[]): Options | string => {
  const restore = args.at(0) === 'restore-removed';
  const flags = restore ? args.slice(1) : args;
  const fileAt = flags.indexOf('--file');
  const file = fileAt === -1 ? null : (flags.at(fileAt + 1) ?? null);
  const unknown = flags.find(
    (arg, index) => arg !== '--apply' && index !== fileAt && (fileAt === -1 || index !== fileAt + 1)
  );
  if (unknown !== undefined) return `Unknown argument: ${unknown}`;
  const apply = flags.includes('--apply');
  if (file === null && (apply || restore)) {
    return restore
      ? 'restore-removed needs --file <the file clean-up wrote>'
      : '--apply needs --file <a new file outside the repository>: everything removed is written there first';
  }
  return { restore, apply, file };
};

const countsLine = ({ rows, fields, links, collections }: CleanupCounts): string =>
  `rows ${rows}, fields ${fields}, links ${links}, collections ${collections}`;

const cleanUp = async (db: Db, { apply, file }: Options): Promise<string[]> => {
  const { entries, keptRetired } = await planCleanup(db);
  const summary = summarizeCleanup(entries, keptRetired);
  if (!apply || file === null) {
    return [
      ...summary,
      'Dry run: nothing changed. Run again with --apply --file <path> to remove it.',
    ];
  }
  await writeRemovedFile(file, entries, REPOSITORY);
  const counts = await applyRemovals(db, entries);
  return [...summary, `Removed: ${countsLine(counts)}. What was removed is in ${file}.`];
};

const restore = async (db: Db, { apply, file }: Options): Promise<string[]> => {
  const entries = file === null ? [] : await readRemovedFile(file);
  const summary = ['The file holds:', ...summarizeCleanup(entries, [])];
  if (!apply)
    return [...summary, 'Dry run: nothing changed. Run again with --apply to put it back.'];
  return [
    ...summary,
    `Put back what was missing: ${countsLine(await restoreRemoved(db, entries))}.`,
  ];
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const options = parseOptions(process.argv.slice(2));
  if (typeof options === 'string') {
    console.error(options);
    process.exitCode = 1;
  } else {
    withDatabase(async (db) => {
      console.info(
        (options.restore ? await restore(db, options) : await cleanUp(db, options)).join('\n')
      );
    }).catch((error: unknown) => {
      console.error('The clean-up stopped:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
  }
}
