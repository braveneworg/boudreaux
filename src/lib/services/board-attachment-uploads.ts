/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardAttachmentKindOrRefusal } from '@/lib/board/board-attachment-rules';
import type { BoardAttachmentKind } from '@/lib/constants/board-attachments';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { RequestBoardUploadInput } from '@/lib/validation/board-attachment-schema';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { assertCanTakePart, BoardRuleError } from './board-rules';
import { acceptsUploadAgreement, assertUploadsSetUp } from './board-upload-address';

/**
 * Implementation of the draft module, behind its interface
 * (`BoardAttachmentService`): who may upload, what is accepted, and what
 * becomes of an upload that a confirm does not turn into a new draft
 * (ADR-0034). Nothing outside the module imports this.
 *
 * An upload no attachment points at is deleted, since nothing else would
 * delete it sooner than the bucket's one-day expiry; one a draft was made
 * from is that draft's, whose re-encode reads it.
 */

export const MAY_NOT_ATTACH_MESSAGE = 'A moderator has to let you attach video and audio first.';
const DRAFT_TAKEN_MESSAGE = 'You already have an attachment waiting. Post it or remove it first.';

/** A rule of the draft module a member broke, in words written for them. */
export const draftRefusal = (message: string): BoardRuleError =>
  new BoardRuleError('INVALID_INPUT', message);

/** Refuse anyone who may not attach right now, and everyone while attaching is not set up. */
export const assertMayAttach = (viewer: BoardViewer): void => {
  assertCanTakePart(viewer);

  if (viewer.attaches === 'never') {
    throw draftRefusal(MAY_NOT_ATTACH_MESSAGE);
  }

  assertUploadsSetUp();
};

/** The kind an upload of this type and size is accepted as. Throws the rule it breaks. */
export const acceptedKindOf = (contentType: string, bytes: number): BoardAttachmentKind => {
  const accepted = boardAttachmentKindOrRefusal(contentType, bytes);
  if ('refusal' in accepted) {
    throw draftRefusal(accepted.refusal);
  }

  return accepted.kind;
};

/**
 * A request for an upload address that breaks no rule, the day's allowance
 * aside (`issueUploadAddress`). Nothing is written here: a refused request
 * leaves no trace.
 *
 * @returns Whether the member accepts the upload agreement with the
 *   request, which is then to be recorded.
 * @throws BoardRuleError naming the broken rule.
 */
export const allowedUploadRequest = async (
  viewer: BoardViewer,
  { contentType, fileSize, acceptAgreement }: RequestBoardUploadInput
): Promise<{ acceptsAgreement: boolean }> => {
  assertMayAttach(viewer);
  acceptedKindOf(contentType, fileSize);

  // A courtesy before the upload; the rule itself is held when the row is made.
  if ((await BoardAttachmentRepository.findDraftOf(viewer.id)) !== null) {
    throw draftRefusal(DRAFT_TAKEN_MESSAGE);
  }

  return { acceptsAgreement: await acceptsUploadAgreement(viewer.id, acceptAgreement) };
};

/** The id of the draft the member holds when it was made from this upload, or `null`. */
const draftMadeFrom = async (holderId: string, uploadKey: string): Promise<string | null> => {
  const held = await BoardAttachmentRepository.findDraftOf(holderId);

  return held?.uploadKey === uploadKey ? held.id : null;
};

/**
 * Delete an upload a confirm refused, unless an attachment was made from
 * it: that attachment's row is what deletes it. A draft's upload goes when
 * the draft is removed, and that of a draft removed while it re-encodes
 * goes when the re-encode settles, never under it. Never throws; an upload
 * it cannot ask about is left.
 */
export const deleteRefusedUpload = (uploadKey: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    if (!(await BoardAttachmentRepository.hasAttachmentMadeFrom(uploadKey))) {
      await attachmentStore.deletePrivate([uploadKey]);
    }
  }, 'deleting a refused upload');

/**
 * What a confirm answers a member who already holds a draft. A confirm sent
 * twice finds the draft the first one made from this upload, and answers
 * its id; any other upload is refused, and deleted unless an attachment
 * was made from it.
 *
 * @throws BoardRuleError when the draft they hold is another upload's.
 */
export const draftAlreadyMadeFrom = async (
  holderId: string,
  uploadKey: string
): Promise<string> => {
  const attachmentId = await draftMadeFrom(holderId, uploadKey);
  if (attachmentId !== null) {
    return attachmentId;
  }

  await deleteRefusedUpload(uploadKey);
  throw draftRefusal(DRAFT_TAKEN_MESSAGE);
};
