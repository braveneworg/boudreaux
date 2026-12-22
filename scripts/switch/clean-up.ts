/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/*
 * Removes what the switch leaves behind (#984; the plan in
 * docs/auto-generated/2026-12-21-mongoose-switch-plan.md): orphaned rows and
 * those below them, links to parents that are not stored, fields no schema
 * names, and the retired collections nothing links to. Orphaned purchases
 * and the chat's and submissions' collections are never touched. Everything
 * removed is first written to --file, outside every git checkout; with
 * `restore-removed` it is put back. Dry runs unless given --apply. Prints
 * counts only.
 *
 * Usage: DATABASE_URL='mongodb://…/<database>' pnpm run switch:clean-up [--apply --file <path>]
 *        DATABASE_URL='mongodb://…/<database>' pnpm run switch:restore-removed --file <path> [--apply]
 */
import { pathToFileURL } from 'node:url';

import { applyRemovals, restoreRemoved, type CleanupCounts } from './cleanup-apply';
import { planCleanup } from './cleanup-plan';
import { summarizeCleanup } from './cleanup-report';
import { readRemovedFile, writeRemovedFile } from './removed-file';
import { withDatabase } from '../database/with-database';

import type { Db } from 'mongodb';

/** What one run does: only a run that changes something names a file. */
type CleanUpRun =
  | { action: 'dry run' }
  | { action: 'clean up'; file: string }
  | { action: 'restore'; file: string; apply: boolean };

/** The run the arguments ask for, or why they are refused. */
const parseRun = (args: readonly string[]): CleanUpRun | string => {
  const restoring = args.at(0) === 'restore-removed';
  const flags = restoring ? args.slice(1) : args;
  const fileAt = flags.indexOf('--file');
  const file = fileAt === -1 ? null : (flags.at(fileAt + 1) ?? null);
  const unknown = flags.find(
    (arg, index) => arg !== '--apply' && index !== fileAt && (fileAt === -1 || index !== fileAt + 1)
  );
  if (unknown !== undefined) return `Unknown argument: ${unknown}`;
  const apply = flags.includes('--apply');
  if (restoring) {
    return file === null
      ? 'restore-removed needs --file <the file clean-up wrote>'
      : { action: 'restore', file, apply };
  }
  if (!apply) return { action: 'dry run' };
  return file === null
    ? '--apply needs --file <a new file outside any git checkout>: everything removed is written there first'
    : { action: 'clean up', file };
};

const countsLine = ({ rows, fields, links, collections }: CleanupCounts): string =>
  `rows ${rows}, fields ${fields}, links ${links}, collections ${collections}`;

const dryRun = async (db: Db): Promise<string[]> => {
  const { entries, keptRetired } = await planCleanup(db);
  return [
    ...summarizeCleanup(entries, keptRetired),
    'Dry run: nothing changed. Run again with --apply --file <path> to remove it.',
  ];
};

const cleanUp = async (db: Db, file: string): Promise<string[]> => {
  const { entries, keptRetired } = await planCleanup(db);
  await writeRemovedFile(file, entries);
  const counts = await applyRemovals(db, entries);
  return [
    ...summarizeCleanup(entries, keptRetired),
    `Removed: ${countsLine(counts)}. What was removed is in ${file}.`,
  ];
};

const restore = async (db: Db, file: string, apply: boolean): Promise<string[]> => {
  const entries = await readRemovedFile(file);
  const summary = ['The file holds:', ...summarizeCleanup(entries, [])];
  if (!apply)
    return [...summary, 'Dry run: nothing changed. Run again with --apply to put it back.'];
  return [
    ...summary,
    `Put back what was missing: ${countsLine(await restoreRemoved(db, entries))}.`,
  ];
};

const runOn = (db: Db, run: CleanUpRun): Promise<string[]> => {
  switch (run.action) {
    case 'dry run':
      return dryRun(db);
    case 'clean up':
      return cleanUp(db, run.file);
    case 'restore':
      return restore(db, run.file, run.apply);
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const run = parseRun(process.argv.slice(2));
  if (typeof run === 'string') {
    console.error(run);
    process.exitCode = 1;
  } else {
    withDatabase(async (db) => {
      console.info((await runOn(db, run)).join('\n'));
    }).catch((error: unknown) => {
      console.error('The clean-up stopped:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
  }
}
