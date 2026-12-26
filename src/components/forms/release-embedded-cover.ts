/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import { updateReleaseCoverArtAction } from '@/lib/actions/update-release-cover-art-action';
import type { ReleaseFormData } from '@/lib/validation/create-release-schema';

import {
  coverArtUploadTarget,
  finalizeStep,
  generateVariantsStep,
  putCoverArt,
} from './fields/cover-art-upload-steps';
import { VALID_IMAGE_TYPES } from './fields/use-cover-art-upload';

import type { ReleaseAutoCreatedPayload } from './digital-formats/types';
import type { UseFormReturn } from 'react-hook-form';

/**
 * The picture an MP3 carries becomes its release's cover the way a file the
 * admin chooses does: it is uploaded to the release's stable cover key, its
 * variants are generated, the key is finalized, and the release stores the
 * URL. The release holds a URL, never the picture itself (#988), so the
 * release must exist before its cover is stored.
 */

export type EmbeddedCoverResult =
  { success: true; cdnUrl: string } | { success: false; error: string };

/**
 * Upload an MP3's picture as the cover of an existing release and store its
 * URL on the release.
 *
 * @param releaseId - The release that takes the cover. It must exist.
 * @param cover - The picture, as `extractAudioMetadata` returns it.
 * @returns The stored URL, or the reason nothing was stored. Never throws. A
 *   failed variant or finalize step is not a failure: the cover is on S3.
 */
export const storeEmbeddedCover = async (
  releaseId: string,
  cover: File
): Promise<EmbeddedCoverResult> => {
  if (!VALID_IMAGE_TYPES.includes(cover.type)) {
    return { success: false, error: 'it is not a JPEG, PNG, WebP or GIF image' };
  }
  try {
    const { targetEntityId, stableS3Key } = coverArtUploadTarget(cover, 'releases', releaseId);
    const { cdnUrl, s3Key } = await putCoverArt({
      file: cover,
      entityType: 'releases',
      targetEntityId,
      stableS3Key,
    });
    if (!cdnUrl) return { success: false, error: 'the upload returned no address' };

    await generateVariantsStep(cdnUrl);
    await finalizeStep({ entityType: 'releases', entityId: releaseId, s3Key });

    const stored = await updateReleaseCoverArtAction(releaseId, cdnUrl);
    return stored.success
      ? { success: true, cdnUrl }
      : { success: false, error: stored.error ?? 'the release did not take it' };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'the upload failed' };
  }
};

const notStored = (reason: string): string =>
  `The MP3's picture could not be stored as the cover (${reason}). Choose a cover image for the release.`;

/**
 * Create mode: store the cover of the release an MP3 upload just created. A
 * failure leaves the release as it was created, without a cover, and tells
 * the admin. Never throws, so the form can open the release either way.
 */
export const coverCreatedRelease = async ({
  releaseId,
  metadata,
}: ReleaseAutoCreatedPayload): Promise<void> => {
  if (!metadata.embeddedCover) return;
  const stored = await storeEmbeddedCover(releaseId, metadata.embeddedCover);
  if (!stored.success) {
    toast.warning('Release created without a cover', { description: notStored(stored.error) });
  }
};

type CoverForm = Pick<UseFormReturn<ReleaseFormData>, 'getValues' | 'setValue'>;

/**
 * Edit mode: an MP3's picture fills a release that has no cover. A cover the
 * release already has stays: the stable key means uploading the picture would
 * replace it at once, before any Save.
 */
export const fillEmptyCover = async (
  releaseId: string,
  cover: File | undefined,
  { getValues, setValue }: CoverForm
): Promise<void> => {
  if (!cover || getValues('coverArt')) return;
  const stored = await storeEmbeddedCover(releaseId, cover);
  if (!stored.success) {
    toast.warning('The cover was not filled from the MP3', {
      description: notStored(stored.error),
    });
    return;
  }
  setValue('coverArt', stored.cdnUrl, { shouldDirty: true, shouldValidate: true });
  toast.success('Cover art uploaded');
};
