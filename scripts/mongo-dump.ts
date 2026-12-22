/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Dumps a database to a gzip'd `mongodump` archive and keeps the folder's
 * newest five, for `pnpm run mongo:dump` (scripts/mongo-backup.ts).
 */

import { dirname, resolve } from 'path';

import { cleanupOldBackups } from './mongo-backup-retention';
import { exitText, runMongoTool, startFailureOf, TOOLS_HELP } from './mongo-tool';
import { parseMongoUri } from './mongo-uri';
import { existsSync, mkdirSync } from '../src/lib/system-utils';

const failDump = (...lines: string[]): never => {
  console.error('');
  lines.forEach((line) => console.error(line));
  process.exit(1);
};

/**
 * Create a MongoDB dump. Exits 1 when mongodump cannot be started or fails;
 * never prints the URI, which carries the credentials.
 */
export const dumpDatabase = async (dbUrl: string, outputFile?: string): Promise<void> => {
  const { uri, database } = parseMongoUri(dbUrl);

  // Generate default filename if not provided (ISO 8601 format: YYYY-MM-DDTHH-MM-SS-mongo-backup.archive)
  const timestamp = new Date().toISOString().replace(/:/g, '-').replace(/\..+/, '');
  const defaultFile = `backups/${timestamp}-mongo-backup.archive`;
  const backupPath = resolve(outputFile || defaultFile);

  // Ensure backup directory exists
  const backupDir = dirname(backupPath);
  if (!existsSync(backupDir)) {
    console.info(`Creating backup directory: ${backupDir}`);
    mkdirSync(backupDir, { recursive: true });
  }

  console.info('Starting MongoDB dump...');
  console.info(`Database: ${database}`);
  console.info(`Output file: ${backupPath}`);
  console.info('');

  console.info('Running mongodump...');
  // --gzip compresses the archive
  const run = await runMongoTool('mongodump', uri, [`--archive=${backupPath}`, '--gzip']).catch(
    (error: unknown) =>
      failDump(
        `❌ Backup failed: mongodump could not be started (${startFailureOf(error)}).`,
        ...TOOLS_HELP
      )
  );
  if (run.code !== 0) failDump(`❌ Backup failed: mongodump ${exitText(run)}.`);

  console.info('');
  console.info('✅ Backup completed successfully!');
  console.info(`📁 Backup saved to: ${backupPath}`);
  console.info('');

  // Clean up old backups (keep only 5 most recent), only after a good dump
  cleanupOldBackups(backupDir, 5);

  console.info(`To restore this backup, run:`);
  console.info(`  pnpm run mongo:restore ${backupPath}`);
};
