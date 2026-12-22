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

/**
 * Restore a MongoDB dump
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

  try {
    // Use mongorestore with --archive flag
    // --gzip handles compressed archives
    // --drop drops each collection before restoring
    // --uri includes connection string
    const command = `mongorestore --uri="${uri}" --archive="${backupPath}" --gzip --drop`;

    console.info('Running mongorestore...');
    execSync(command, {
      stdio: 'inherit',
      env: { ...process.env },
    });

    console.info('');
    console.info('✅ Restore completed successfully!');
    console.info(`📁 Database restored from: ${backupPath}`);
  } catch (error) {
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
};
