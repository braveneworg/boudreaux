/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Dumps a database to a gzip'd `mongodump` archive and keeps the folder's
 * newest five, for `pnpm run mongo:dump` (scripts/mongo-backup.ts).
 */

import { dirname, resolve, join } from 'path';

import { parseMongoUri } from './mongo-uri';
import {
  execSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
} from '../src/lib/system-utils';

/**
 * Clean up old backup files, keeping only the most recent ones
 * @param backupDir Directory containing backup files
 * @param keepCount Number of most recent backups to keep (default: 5)
 */
export const cleanupOldBackups = (backupDir: string, keepCount = 5): void => {
  if (!existsSync(backupDir)) {
    return;
  }

  try {
    // Get all .archive files in the backup directory
    const files = readdirSync(backupDir)
      .filter((file) => file.endsWith('.archive'))
      .map((file) => ({
        name: file,
        path: join(backupDir, file),
        mtime: statSync(join(backupDir, file)).mtime.getTime(),
      }))
      // Sort by modification time, newest first
      .sort((a, b) => b.mtime - a.mtime);

    // If we have more than keepCount files, delete the oldest ones
    if (files.length > keepCount) {
      const filesToDelete = files.slice(keepCount);

      if (filesToDelete.length > 0) {
        console.info(`Cleaning up ${filesToDelete.length} old backup(s)...`);

        filesToDelete.forEach((file) => {
          console.info(`  Deleting: ${file.name}`);
          unlinkSync(file.path);
        });

        console.info('');
      }
    }
  } catch (error) {
    console.warn(
      'Warning: Failed to clean up old backups:',
      error instanceof Error ? error.message : 'Unknown error'
    );
  }
};

/**
 * Create a MongoDB dump
 */
export const dumpDatabase = (outputFile: string | undefined, dbUrl: string): void => {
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

  try {
    // Use mongodump with --archive flag for single-file backup
    // --gzip compresses the archive
    // --uri includes connection string
    const command = `mongodump --uri="${uri}" --archive="${backupPath}" --gzip`;

    console.info('Running mongodump...');
    execSync(command, {
      stdio: 'inherit',
      env: { ...process.env },
    });

    console.info('');
    console.info('✅ Backup completed successfully!');
    console.info(`📁 Backup saved to: ${backupPath}`);
    console.info('');

    // Clean up old backups (keep only 5 most recent)
    cleanupOldBackups(backupDir, 5);

    console.info(`To restore this backup, run:`);
    console.info(`  pnpm run mongo:restore ${backupPath}`);
  } catch (error) {
    console.error('');
    console.error('❌ Backup failed!');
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
