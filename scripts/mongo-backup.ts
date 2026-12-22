#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * MongoDB Backup and Restore Script
 * This script provides utilities to dump and restore MongoDB databases
 *
 * Usage:
 *   # Dump database to file
 *   pnpm run mongo:dump [output-file]
 *   # or
 *   ts-node scripts/mongo-backup.ts dump [output-file]
 *
 *   # Restore database from file
 *   pnpm run mongo:restore <input-file>
 *   # or
 *   ts-node scripts/mongo-backup.ts restore <input-file>
 *
 * Examples:
 *   pnpm run mongo:dump
 *   pnpm run mongo:dump backups/2026-02-07T10-00-00-mongo-backup.archive
 *   pnpm run mongo:restore backups/2026-02-07T10-00-00-mongo-backup.archive
 */

import { fileURLToPath } from 'url';

import dotenv from 'dotenv';

import { dumpDatabase } from './mongo-dump';
import { restoreDatabase } from './mongo-restore';

// Load environment variables
dotenv.config({ path: '.env.local' });
dotenv.config(); // This loads .env as fallback

const DATABASE_URL = process.env.DATABASE_URL;

// True when this file is executed directly, not imported (ESM-safe require.main === module)
const isMainModule = process.argv[1] === fileURLToPath(import.meta.url);

// Only check DATABASE_URL if running as main script (not when imported for testing)
if (!DATABASE_URL && isMainModule) {
  console.error('Error: DATABASE_URL environment variable is not set');
  console.error('Please ensure your .env.local or .env file contains DATABASE_URL');
  process.exit(1);
}

/**
 * Display usage information
 */
export const showUsage = (): void => {
  console.info('MongoDB Backup and Restore Script');
  console.info('');
  console.info('Usage:');
  console.info('  pnpm run mongo:dump [output-file]    - Create a database backup');
  console.info('  pnpm run mongo:restore <input-file>  - Restore a database backup');
  console.info('');
  console.info('Examples:');
  console.info('  pnpm run mongo:dump');
  console.info('  pnpm run mongo:dump backups/my-backup.archive');
  console.info('  pnpm run mongo:restore backups/my-backup.archive');
  console.info('');
};

// Main execution - only run when script is executed directly
if (isMainModule) {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === '--help' || command === '-h') {
    showUsage();
    process.exit(0);
  }

  switch (command.toLowerCase()) {
    case 'dump':
    case 'backup':
      await dumpDatabase(args[1], DATABASE_URL ?? '');
      break;

    case 'restore':
      if (!args[1]) {
        console.error('Error: Input file path required for restore');
        console.error('');
        showUsage();
        process.exit(1);
      }
      await restoreDatabase(args[1], DATABASE_URL ?? '');
      break;

    default:
      console.error(`Error: Unknown command '${command}'`);
      console.error('');
      showUsage();
      process.exit(1);
  }
}
