/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Restores a database from a `mongodump` archive, for `pnpm run
 * mongo:restore` (scripts/mongo-backup.ts).
 */

import { resolve } from 'path';

import { parseMongoUri } from './mongo-uri';
import { existsSync, spawn } from '../src/lib/system-utils';

const SUMMARY = /(\d+) document\(s\) restored successfully\. (\d+) document\(s\) failed to restore/;

// The summary is mongorestore's last line; keeping only the log's end lets a
// long restore stream through without holding its whole log.
const LOG_TAIL = 4096;

interface RestoreCounts {
  restored: number;
  failed: number;
}

interface MongorestoreRun {
  code: number | null;
  logTail: string;
}

/** Hides the URI's password, in either spelling, wherever a log line shows it. */
const redactorOf = (uri: string): ((line: string) => string) => {
  const { password } = new URL(uri);
  const spellings = [...new Set([password, decodeURIComponent(password)])].filter(Boolean);
  return (line) => spellings.reduce((shown, secret) => shown.split(secret).join('***'), line);
};

/**
 * Runs mongorestore with no shell, showing its log (stderr) a line at a
 * time as it comes, with the URI's password hidden: mongorestore prints the
 * whole URI when it cannot connect.
 */
const runMongorestore = (uri: string, args: readonly string[]): Promise<MongorestoreRun> =>
  new Promise((done, fail) => {
    const child = spawn('mongorestore', [`--uri=${uri}`, ...args], {
      stdio: ['inherit', 'inherit', 'pipe'],
    });
    const redact = redactorOf(uri);
    let logTail = '';
    let partLine = '';
    const show = (text: string): void => {
      const shown = redact(text);
      process.stderr.write(shown);
      logTail = (logTail + shown).slice(-LOG_TAIL);
    };
    child.stderr.on('data', (chunk: Buffer) => {
      const lines = (partLine + chunk.toString()).split('\n');
      partLine = lines.pop() ?? '';
      lines.forEach((line) => show(`${line}\n`));
    });
    child.on('error', fail);
    child.on('close', (code) => {
      if (partLine) show(partLine);
      done({ code, logTail });
    });
  });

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
const problemsOf = ({ code, logTail }: MongorestoreRun, database: string): string[] => {
  if (code !== 0) return [`❌ Restore failed: mongorestore exited with code ${code}.`];
  const { restored, failed } = countsOf(logTail);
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
  const run = await runMongorestore(uri, [`--archive=${backupPath}`, '--gzip', '--drop']).catch(
    (error: unknown) =>
      failRestore(
        `❌ Restore failed: mongorestore could not be started (${error instanceof Error ? error.message : String(error)}).`,
        'Make sure MongoDB Database Tools are installed:',
        '  macOS: brew install mongodb/brew/mongodb-database-tools',
        '  Ubuntu/Debian: sudo apt-get install mongodb-database-tools',
        '  Windows: Download from https://www.mongodb.com/try/download/database-tools'
      )
  );

  const problems = problemsOf(run, database);
  if (problems.length > 0) failRestore(...problems);

  console.info('');
  console.info(`✅ Restore completed: ${countsOf(run.logTail).restored} documents restored.`);
  console.info(`📁 Database restored from: ${backupPath}`);
};
