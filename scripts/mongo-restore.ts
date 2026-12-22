/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Restores a database from a `mongodump` archive, for `pnpm run
 * mongo:restore` (scripts/mongo-backup.ts).
 */

import { resolve } from 'path';

import {
  exitText,
  runMongoTool,
  startFailureOf,
  TOOLS_HELP,
  type MongoToolRun,
} from './mongo-tool';
import { parseMongoUri } from './mongo-uri';
import { existsSync } from '../src/lib/system-utils';

const SUMMARY = /(\d+) document\(s\) restored successfully\. (\d+) document\(s\) failed to restore/;

interface RestoreCounts {
  restored: number;
  failed: number;
}

/** mongorestore's closing counts; none restored when its log names none. */
const countsOf = (logTail: string): RestoreCounts => {
  const match = SUMMARY.exec(logTail);
  return { restored: Number(match?.[1] ?? 0), failed: Number(match?.[2] ?? 0) };
};

const failRestore = (...lines: string[]): never => {
  console.error('');
  lines.forEach((line) => console.error(line));
  process.exit(1);
};

/** Why a finished mongorestore run is not a restore, or nothing when it is one. */
const problemsOf = (run: MongoToolRun, database: string): string[] => {
  if (run.code !== 0) return [`❌ Restore failed: mongorestore ${exitText(run)}.`];
  const { restored, failed } = countsOf(run.logTail);
  if (failed > 0) {
    return [`❌ Restore failed: ${failed} documents failed to restore (${restored} restored).`];
  }
  if (restored > 0) return [];
  // An archive keeps its source database's name, and mongorestore restores
  // only the target's own names from it: under another name, nothing.
  return [
    '❌ Restore failed: mongorestore restored no documents.',
    'An archive keeps the name of the database it was dumped from. To restore it under ' +
      'another name, run mongorestore with a --uri that names no database, and ' +
      `--nsFrom='<source database>.*' --nsTo='${database}.*' (see README.md).`,
  ];
};

/**
 * Restore a MongoDB dump. Exits 1 when mongorestore fails, when any document
 * fails to restore, or when it restores none, which it does without failing
 * when the archive's database name is not the target's. Never prints the
 * URI, which carries the credentials.
 */
export const restoreDatabase = async (inputFile: string, dbUrl: string): Promise<void> => {
  const { uri, database } = parseMongoUri(dbUrl);
  const backupPath = resolve(inputFile);

  if (!existsSync(backupPath)) {
    failRestore(`Error: Backup file not found: ${backupPath}`);
  }

  console.info('⚠️  WARNING: This will restore the database and may overwrite existing data!');
  console.info(`Database: ${database}`);
  console.info(`Input file: ${backupPath}`);
  console.info('');
  console.info('Running mongorestore...');

  // --drop drops each collection before restoring it
  const run = await runMongoTool('mongorestore', uri, [
    `--archive=${backupPath}`,
    '--gzip',
    '--drop',
  ]).catch((error: unknown) =>
    failRestore(
      `❌ Restore failed: mongorestore could not be started (${startFailureOf(error)}).`,
      ...TOOLS_HELP
    )
  );

  const problems = problemsOf(run, database);
  if (problems.length > 0) failRestore(...problems);

  console.info('');
  console.info(`✅ Restore completed: ${countsOf(run.logTail).restored} documents restored.`);
  console.info(`📁 Database restored from: ${backupPath}`);
};
