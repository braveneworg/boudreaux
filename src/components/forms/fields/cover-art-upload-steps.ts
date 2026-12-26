/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import { finalizeCoverArtUploadAction } from '@/lib/actions/finalize-cover-art-upload-action';
import { generateImageVariantsAction } from '@/lib/actions/generate-image-variants-action';
import { getPresignedUploadUrlsAction } from '@/lib/actions/presigned-upload-actions';
import { uploadFileToS3 } from '@/lib/utils/direct-upload';

/**
 * The steps of a cover upload, in the order a cover takes them: presign and
 * `PUT` the file, generate its width variants, then finalize the stable key.
 * The cover field runs them for a file the admin chooses
 * (`use-cover-art-upload.ts`) and the release form for the picture an MP3
 * carries (`release-embedded-cover.ts`), so both store a cover the same way.
 */

export type CoverArtEntityType =
  'artists' | 'releases' | 'tracks' | 'notifications' | 'featured-artists';

/**
 * Where a cover goes. With an entity id it is the entity's one stable key,
 * `media/<entityType>/<entityId>/cover.<extension>`, so a new cover replaces
 * the old one. Without one the presign action names the key.
 */
export const coverArtUploadTarget = (
  file: File,
  entityType: CoverArtEntityType,
  entityId: string | undefined
): { useStableKey: boolean; targetEntityId: string; stableS3Key: string | undefined } => {
  const useStableKey = typeof entityId === 'string' && entityId.length > 0;
  const targetEntityId = useStableKey ? entityId : crypto.randomUUID();
  const inferredExtension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const stableS3Key = useStableKey
    ? `media/${entityType}/${entityId}/cover.${inferredExtension}`
    : undefined;
  return { useStableKey, targetEntityId, stableS3Key };
};

interface PutCoverArtParams {
  file: File;
  entityType: CoverArtEntityType;
  targetEntityId: string;
  stableS3Key: string | undefined;
  /** Stops a PUT that has not started, and aborts one that has. */
  signal?: AbortSignal;
}

/**
 * Presign and `PUT` the cover.
 *
 * @returns The cover's CDN URL (possibly empty) and the S3 key it went to.
 * @throws Error with the reason when the presign or the `PUT` fails, or the
 *   signal aborts.
 */
export const putCoverArt = async ({
  file,
  entityType,
  targetEntityId,
  stableS3Key,
  signal,
}: PutCoverArtParams): Promise<{ cdnUrl: string | undefined; s3Key: string }> => {
  const presignedResult = await getPresignedUploadUrlsAction(entityType, targetEntityId, [
    {
      fileName: file.name,
      contentType: file.type,
      fileSize: file.size,
      ...(stableS3Key ? { existingS3Key: stableS3Key } : {}),
    },
  ]);

  if (!presignedResult.success || !presignedResult.data?.[0]) {
    throw new Error(presignedResult.error || 'Failed to get upload URL');
  }

  signal?.throwIfAborted();
  const uploadResult = await uploadFileToS3(
    file,
    presignedResult.data[0],
    ...(signal ? [signal] : [])
  );
  if (!uploadResult.success) throw new Error(uploadResult.error || 'Upload failed');

  return { cdnUrl: uploadResult.cdnUrl, s3Key: presignedResult.data[0].s3Key };
};

/**
 * Trigger srcset variant generation for the uploaded cover and surface any
 * failure via toast. Returns whether the step succeeded so the caller can
 * suppress the final success toast when variants are missing.
 */
export const generateVariantsStep = async (cdnUrl: string): Promise<boolean> => {
  try {
    const result = await generateImageVariantsAction(cdnUrl);
    if (result.success) return true;
    console.warn('[Cover Art] Variant generation reported failure:', result.error);
    toast.error(
      `Cover uploaded, but variant generation failed: ${result.error ?? 'unknown error'}. Re-run \`pnpm run images:generate-variants\` to backfill.`
    );
    return false;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.warn('[Cover Art] Variant generation threw:', err);
    toast.error(`Cover uploaded, but variant generation threw: ${message}`);
    return false;
  }
};

interface FinalizeStepParams {
  entityType: CoverArtEntityType;
  entityId: string;
  s3Key: string;
}

/**
 * Promote the stable-key upload to its canonical record. Failures are logged
 * but non-fatal — the cover is already on S3 at the stable key.
 */
export const finalizeStep = async ({
  entityType,
  entityId,
  s3Key,
}: FinalizeStepParams): Promise<void> => {
  try {
    const finalizeResult = await finalizeCoverArtUploadAction(entityType, entityId, s3Key);
    if (!finalizeResult.success) {
      console.warn('[Cover Art] Finalize step reported failure:', finalizeResult.error);
    }
  } catch (err) {
    console.warn('[Cover Art] Finalize step threw:', err);
  }
};
