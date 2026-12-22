/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { DeleteObjectsCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';

import { log } from './log';

/** Every key in the bucket under the prefix. */
export const listAllKeys = async (
  s3: S3Client,
  bucket: string,
  prefix: string
): Promise<string[]> => {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const response = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: token,
      })
    );
    for (const obj of response.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key);
    }
    token = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (token);
  return keys;
};

/** Delete orphans in batches of 1000 (the S3 DeleteObjects limit). */
export const deleteOrphansInBatches = async (
  s3: S3Client,
  bucket: string,
  orphans: string[]
): Promise<number> => {
  let totalDeleted = 0;
  for (let i = 0; i < orphans.length; i += 1000) {
    const batch = orphans.slice(i, i + 1000);
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      })
    );
    totalDeleted += batch.length;
    log(`Deleted batch ${i / 1000 + 1} (${batch.length} key(s))`, 'info');
  }
  return totalDeleted;
};

/**
 * CloudFront invalidation — single wildcard for the entire prefix. Honors the
 * --no-invalidate flag and a missing distribution id (logging a skip in the
 * latter case). Failures are non-fatal.
 */
export const invalidateCloudFront = async (
  invalidate: boolean,
  region: string,
  prefix: string
): Promise<void> => {
  const distributionId = process.env.CLOUDFRONT_DISTRIBUTION_ID;
  if (!distributionId) {
    log('CLOUDFRONT_DISTRIBUTION_ID not set — skipping invalidation', 'info');
    return;
  }
  if (!invalidate) return;

  try {
    const cf = new CloudFrontClient({ region });
    await cf.send(
      new CreateInvalidationCommand({
        DistributionId: distributionId,
        InvalidationBatch: {
          CallerReference: `cleanup-orphans-${Date.now()}`,
          Paths: { Quantity: 1, Items: [`/${prefix}*`] },
        },
      })
    );
    log(`CloudFront invalidation initiated for /${prefix}*`, 'success');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown';
    log(`CloudFront invalidation failed (non-fatal): ${msg}`, 'warning');
  }
};
