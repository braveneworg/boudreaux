/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Restores a database from a `mongodump` archive, for `pnpm run
 * mongo:restore` (scripts/mongo-backup.ts).
 */

import { resolve } from 'path';

import { parseMongoUri } from './mongo-backup-uri';
import { execSync, existsSync } from '../src/lib/system-utils';

const RESTORED = /(\d+) document\(s\) restored successfully/;

/** The documents mongorestore's log says it restored; 0 when it names no count. */
const restoredDocuments = (output: string): number => Number(RESTORED.exec(output)?.[1] ?? 0);

/**
 * Restore a MongoDB dump. Exits 1 when mongorestore fails or restores no
 * documents, which it does without failing when the archive's database
 * name is not the target's.
 */
export const restoreDatabase = (inputFile: string, dbUrl: string): void => {
  const { uri, database } = parseMongoUri(dbUrl);
  const backupPath = resolve(inputFile);

  if (!existsSync(backupPath)) {
    console.error(`Error: Backup file not found: ${backupPath}`);
    process.exit(1);
  }

  console.info('⚠️  WARNING: This will restore the database and may overwrite existing data!');
  console.info(`Database: ${database}`);
  console.info(`Input file: ${backupPath}`);
  console.info('');

  // In a real scenario, you might want to add a confirmation prompt here
  // For now, we'll proceed directly

  // Use mongorestore with --archive flag
  // --gzip handles compressed archives
  // --drop drops each collection before restoring
  // --uri includes connection string
  // 2>&1 captures its log, where it reports how many documents it restored
  const command = `mongorestore --uri="${uri}" --archive="${backupPath}" --gzip --drop 2>&1`;

  console.info('Running mongorestore...');
  let output: string;
  try {
    output = execSync(command, {
      encoding: 'utf8',
      stdio: ['inherit', 'pipe', 'inherit'],
      env: { ...process.env },
    });
  } catch (error) {
    const failedOutput: unknown = error instanceof Error ? Reflect.get(error, 'stdout') : undefined;
    if (typeof failedOutput === 'string' && failedOutput) {
      console.error(failedOutput.trimEnd());
    }
    console.error('');
    console.error('❌ Restore failed!');
    if (error instanceof Error) {
      console.error(`Error: ${error.message}`);
    }
    console.error('');
    console.error('Make sure MongoDB Database Tools are installed:');
    console.error('  macOS: brew install mongodb/brew/mongodb-database-tools');
    console.error('  Ubuntu/Debian: sudo apt-get install mongodb-database-tools');
    console.error('  Windows: Download from https://www.mongodb.com/try/download/database-tools');
    process.exit(1);
  }

  console.info(output.trimEnd());
  const restored = restoredDocuments(output);
  if (restored === 0) {
    console.error('');
    console.error('❌ Restore failed: mongorestore restored no documents.');
    console.error(
      'An archive keeps the name of the database it was dumped from. To restore it ' +
        `under another name, run mongorestore with --nsFrom='<source database>.*' --nsTo='${database}.*'.`
    );
    process.exit(1);
  }

  console.info('');
  console.info(`✅ Restore completed: ${restored} documents restored.`);
  console.info(`📁 Database restored from: ${backupPath}`);
};
