/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Keeps a backup folder to its newest archives, for scripts/mongo-dump.ts.
 */

import { join } from 'path';

import { existsSync, readdirSync, statSync, unlinkSync } from '../src/lib/system-utils';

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
