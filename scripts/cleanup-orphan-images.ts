#!/usr/bin/env node

/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * One-shot cleanup: delete S3 objects under a prefix that no DB row
 * references. Targets the random-UUID orphans accumulated by older versions
 * of `CoverArtField` (when each upload created a fresh `crypto.randomUUID()`
 * directory) plus anything else that drifted out of sync with the DB.
 *
 * Defaults to dry-run AND `media/featured-artists/` since that's the prefix
 * with the most accumulated drift. Use `--prefix` to point it elsewhere.
 *
 * Algorithm — directory-level matching:
 *   1. Collect every DB-referenced cover-art URL (Release.coverArt,
 *      FeaturedArtist.coverArt, Image.src), reduce to S3 keys.
 *   2. From those keys, build the set of "referenced directories" (parent
 *      prefixes ending in `/`).
 *   3. Walk S3 under the requested prefix. Any object whose parent directory
 *      is NOT in the referenced set is an orphan.
 *
 * Why directory-level: the variant generator emits siblings (`cover_w640.webp`,
 * etc.) under the same prefix as the original. The DB only references the
 * original, but the variants are legitimate. As long as ANY file in a directory
 * is DB-referenced, every file in that directory is kept.
 *
 * Usage:
 *   pnpm run images:cleanup-orphans
 *   pnpm run images:cleanup-orphans -- --execute
 *   pnpm run images:cleanup-orphans -- --execute --prefix media/releases/coverart/
 *   pnpm run images:cleanup-orphans -- --execute --no-invalidate
 *
 * Required env: S3_BUCKET, DATABASE_URL, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 * Optional env: AWS_REGION (default us-east-1), CLOUDFRONT_DISTRIBUTION_ID
 */

import { S3Client } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

import { openDatabase } from './database/open-database';
import { deleteOrphansInBatches, invalidateCloudFront, listAllKeys } from './orphan-images/bucket';
import { colors, log } from './orphan-images/log';
import { collectReferencedDirs, parentPrefix } from './orphan-images/references';

dotenv.config({ path: '.env.local' });
dotenv.config();

interface CliOptions {
  prefix: string;
  execute: boolean;
  invalidate: boolean;
  help: boolean;
}

export const parseArgs = (argv: string[]): CliOptions => {
  const opts: CliOptions = {
    prefix: 'media/featured-artists/',
    execute: false,
    invalidate: true,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv.at(i);
    if (arg === '--execute') opts.execute = true;
    else if (arg === '--no-invalidate') opts.invalidate = false;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if ((arg === '--prefix' || arg === '-p') && i + 1 < argv.length) {
      opts.prefix = argv[++i];
      if (!opts.prefix.endsWith('/')) opts.prefix += '/';
    }
  }
  return opts;
};

/** Log up to 20 orphan keys for visibility, plus an "and N more" summary line. */
const logOrphanSample = (orphans: string[]): void => {
  const sample = orphans.slice(0, 20);
  for (const k of sample) {
    log(`  ${colors.dim}-${colors.reset} ${k}`, 'info');
  }
  if (orphans.length > sample.length) {
    log(`  ${colors.dim}... and ${orphans.length - sample.length} more${colors.reset}`, 'info');
  }
};

const HELP = `
${colors.cyan}Cleanup S3 orphan images${colors.reset}

Walks an S3 prefix and deletes objects whose parent directory contains no
DB-referenced cover-art URL. Directory-level matching keeps width variants
(\`cover_w640.webp\`, etc.) safe alongside their referenced original.

${colors.yellow}Usage:${colors.reset}
  pnpm run images:cleanup-orphans
  pnpm run images:cleanup-orphans -- --execute
  pnpm run images:cleanup-orphans -- --execute --prefix media/releases/coverart/
  pnpm run images:cleanup-orphans -- --execute --no-invalidate

${colors.yellow}Flags:${colors.reset}
  --execute              Actually delete (default: dry-run)
  --prefix <prefix>      S3 prefix to scan (default: media/featured-artists/)
  --no-invalidate        Skip CloudFront cache invalidation
  --help, -h             Print usage

${colors.yellow}Required env:${colors.reset} S3_BUCKET, DATABASE_URL, AWS_*
${colors.yellow}Optional env:${colors.reset} AWS_REGION (default us-east-1), CLOUDFRONT_DISTRIBUTION_ID
`;

/**
 * Validate required env and resolve the bucket, region and database. Exits the process with
 * code 1 if S3_BUCKET or DATABASE_URL is missing.
 */
const resolveRequiredEnv = (): { bucket: string; region: string; databaseUrl: string } => {
  const bucket = process.env.S3_BUCKET;
  const region = process.env.AWS_REGION ?? 'us-east-1';
  if (!bucket) {
    log('S3_BUCKET env var is required', 'error');
    process.exit(1);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    log('DATABASE_URL env var is required', 'error');
    process.exit(1);
  }
  return { bucket, region, databaseUrl };
};

const main = async (): Promise<void> => {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.info(HELP);
    return;
  }

  const { bucket, region, databaseUrl } = resolveRequiredEnv();

  const s3 = new S3Client({ region });
  const database = openDatabase(databaseUrl);

  log(opts.execute ? 'LIVE RUN — files will be deleted' : 'DRY RUN — no deletions', 'warning');
  log(`Scanning s3://${bucket}/${opts.prefix}...`, 'info');

  try {
    // 1 & 2. Collect DB-referenced cover-art keys and their parent directories.
    const { referencedKeys, referencedDirs } = await collectReferencedDirs(database);
    log(
      `DB references ${referencedKeys.size} cover-art key(s) across ${referencedDirs.size} directory(ies)`,
      'info'
    );

    // 3. List S3 objects under the requested prefix.
    const allKeys = await listAllKeys(s3, bucket, opts.prefix);
    log(`Found ${allKeys.length} S3 object(s) under ${opts.prefix}`, 'info');

    if (allKeys.length === 0) {
      log('Nothing to scan. Done.', 'success');
      await database.close();
      process.exit(0);
    }

    // 4. Filter to orphans: keys whose parent dir is not referenced.
    const orphans = allKeys.filter((k) => !referencedDirs.has(parentPrefix(k)));
    log(
      `${orphans.length} orphan(s) — directories with no DB-referenced cover art`,
      orphans.length > 0 ? 'warning' : 'success'
    );

    if (orphans.length === 0) {
      log('Nothing to do.', 'success');
      await database.close();
      process.exit(0);
    }

    // Sample up to 20 for visibility before deletion.
    logOrphanSample(orphans);

    if (!opts.execute) {
      log('DRY RUN — re-run with --execute to delete.', 'warning');
      await database.close();
      process.exit(0);
    }

    // 5. Delete in batches of 1000 (S3 DeleteObjects limit).
    const totalDeleted = await deleteOrphansInBatches(s3, bucket, orphans);

    // 6. CloudFront invalidation — single wildcard for the entire prefix.
    await invalidateCloudFront(opts.invalidate, region, opts.prefix);

    log(`Done. Deleted ${totalDeleted} orphan(s).`, 'success');
  } finally {
    await database.close();
  }
};

/* istanbul ignore next -- top-level CLI entry */
if (
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('cleanup-orphan-images.ts')
) {
  main().catch((err) => {
    log(err instanceof Error ? err.message : String(err), 'error');
    process.exit(1);
  });
}
