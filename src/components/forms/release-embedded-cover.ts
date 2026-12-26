/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { toast } from 'sonner';

import { notifyIfStaleServerAction } from '@/components/stale-page-toast';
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

export type StoredCoverResult =
  { success: true; cdnUrl: string } | { success: false; error: string };

/** How long storing a cover may hold the form, the admin's own upload included. */
export const COVER_TIME_LIMIT_MS = 60_000;

const TOOK_TOO_LONG: StoredCoverResult = { success: false, error: 'it took too long' };

/** A thrown step as a result. A page older than the deploy also gets the reload toast. */
const failureOf = (error: unknown): StoredCoverResult => {
  if (notifyIfStaleServerAction(error)) return { success: false, error: 'the page is out of date' };
  return { success: false, error: error instanceof Error ? error.message : 'the upload failed' };
};

const storeCoverUrl = async (releaseId: string, cdnUrl: string): Promise<StoredCoverResult> => {
  const stored = await updateReleaseCoverArtAction(releaseId, cdnUrl);
  return stored.success
    ? { success: true, cdnUrl }
    : { success: false, error: stored.error ?? 'the release did not take it' };
};

/**
 * Upload an MP3's picture as the cover of an existing release and store its
 * URL on the release.
 *
 * @param releaseId - The release that takes the cover. It must exist.
 * @param cover - The picture, as `extractAudioMetadata` returns it.
 * @param signal - Aborts the PUT and every step after the current one.
 * @returns The stored URL, or the reason nothing was stored. Never throws. A
 *   failed variant or finalize step is not a failure: the cover is on S3.
 */
export const storeEmbeddedCover = async (
  releaseId: string,
  cover: File,
  signal?: AbortSignal
): Promise<StoredCoverResult> => {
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
      signal,
    });
    if (!cdnUrl) return { success: false, error: 'the upload returned no address' };

    signal?.throwIfAborted();
    await generateVariantsStep(cdnUrl);
    signal?.throwIfAborted();
    await finalizeStep({ entityType: 'releases', entityId: releaseId, s3Key });
    signal?.throwIfAborted();

    return await storeCoverUrl(releaseId, cdnUrl);
  } catch (error) {
    return failureOf(error);
  }
};

/**
 * Store a cover while a progress toast shows. After
 * {@link COVER_TIME_LIMIT_MS} the signal aborts and the answer is a failure,
 * whether or not the hung step ever ends, so the form is never stuck.
 */
const withinTimeLimit = async <T>(
  store: (signal: AbortSignal) => Promise<T>
): Promise<T | StoredCoverResult> => {
  const limit = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<StoredCoverResult>((resolve) => {
    timer = setTimeout(() => {
      limit.abort();
      resolve(TOOK_TOO_LONG);
    }, COVER_TIME_LIMIT_MS);
  });
  const progress = toast.loading('Storing the cover of the release…');
  try {
    return await Promise.race([store(limit.signal), timeUp]);
  } catch (error) {
    return failureOf(error);
  } finally {
    clearTimeout(timer);
    toast.dismiss(progress);
  }
};

const pictureNotStored = (reason: string): string =>
  `The MP3's picture could not be stored as the cover (${reason}). Choose a cover image for the release.`;

const choiceNotStored = (reason: string): string =>
  `The cover you chose could not be stored (${reason}). Choose it again for the release.`;

type CoverForm = Pick<UseFormReturn<ReleaseFormData>, 'getValues' | 'setValue'>;

/**
 * Create mode: store the cover of the release an MP3 upload just created. A
 * cover the admin chose in the form wins over the MP3's picture, which would
 * replace it under the same stable key. A failure leaves the release as it
 * was created, without a cover, and tells the admin. Never throws, so the
 * form can open the release either way.
 *
 * @param coverUpload - The admin's own cover upload, when one is running.
 */
export const coverCreatedRelease = async (
  { releaseId, metadata: { embeddedCover } }: ReleaseAutoCreatedPayload,
  { getValues }: CoverForm,
  coverUpload?: Promise<void>
): Promise<void> => {
  if (!embeddedCover && !coverUpload && !getValues('coverArt')) return;

  let describe = coverUpload ? choiceNotStored : pictureNotStored;
  const stored = await withinTimeLimit(async (signal) => {
    await coverUpload;
    signal.throwIfAborted();
    const chosen = getValues('coverArt');
    describe = chosen ? choiceNotStored : pictureNotStored;
    if (chosen) return storeCoverUrl(releaseId, chosen);
    return embeddedCover ? storeEmbeddedCover(releaseId, embeddedCover, signal) : undefined;
  });
  if (!stored || stored.success) return;

  toast.warning('Release created without a cover', { description: describe(stored.error) });
};

/**
 * Edit mode: an MP3's picture fills a cover field that is empty. A cover the
 * field holds stays, and so does one the admin is uploading: the
 * stable key means uploading the picture would replace it at once, before
 * any Save.
 *
 * @param coverUpload - The admin's own cover upload, when one is running.
 */
export const fillEmptyCover = async (
  releaseId: string,
  cover: File | undefined,
  { getValues, setValue }: CoverForm,
  coverUpload?: Promise<void>
): Promise<void> => {
  if (!cover || getValues('coverArt')) return;

  let describe = coverUpload ? choiceNotStored : pictureNotStored;
  const stored = await withinTimeLimit(async (signal) => {
    await coverUpload;
    signal.throwIfAborted();
    describe = pictureNotStored;
    return getValues('coverArt') ? undefined : storeEmbeddedCover(releaseId, cover, signal);
  });
  if (!stored) return;
  if (!stored.success) {
    toast.warning('The cover was not filled from the MP3', {
      description: describe(stored.error),
    });
    return;
  }
  // The cover field is closed meanwhile; a cover that still got in is a choice.
  if (getValues('coverArt')) return;
  setValue('coverArt', stored.cdnUrl, { shouldDirty: true, shouldValidate: true });
  toast.success('Cover art uploaded');
};
