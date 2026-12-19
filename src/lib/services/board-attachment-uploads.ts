/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { BoardRuleError } from './board-rules';

/**
 * What becomes of an upload that a confirm does not turn into a new draft
 * (ADR-0034). An upload no attachment points at is deleted, since nothing
 * else would delete it sooner than the bucket's one-day expiry; one a draft
 * was made from is that draft's, whose re-encode reads it.
 */

export const DRAFT_TAKEN_MESSAGE =
  'You already have an attachment waiting. Post it or remove it first.';

/**
 * Delete an upload that became no draft. An upload the member's draft was
 * made from is left: removing that draft deletes it. Never throws.
 */
export const deleteUploadUnlessDrafted = (viewerId: string, uploadKey: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const held = await BoardAttachmentRepository.findDraftOf(viewerId);
    if (held?.uploadKey !== uploadKey) {
      await attachmentStore.deletePrivate([uploadKey]);
    }
  }, 'deleting a refused upload');

/**
 * What a confirm answers a member who already holds a draft. A confirm sent
 * twice finds the draft the first one made from this upload, and answers
 * its id; any other upload is refused and deleted.
 *
 * @throws BoardRuleError when the draft they hold is another upload's.
 */
export const draftAlreadyMadeFrom = async (
  viewerId: string,
  uploadKey: string
): Promise<string> => {
  const held = await BoardAttachmentRepository.findDraftOf(viewerId);
  if (held?.uploadKey === uploadKey) {
    return held.id;
  }

  await boardAttachmentCleanup(
    () => attachmentStore.deletePrivate([uploadKey]),
    'deleting a refused upload'
  );
  throw new BoardRuleError('INVALID_INPUT', DRAFT_TAKEN_MESSAGE);
};
