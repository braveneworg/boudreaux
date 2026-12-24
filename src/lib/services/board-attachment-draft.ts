/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentFileKeys, attachmentStateOf } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { UserRepository } from '@/lib/repositories/user-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { draftRefusal, MAY_NOT_ATTACH_MESSAGE } from './board-attachment-uploads';
import { BoardRuleError } from './board-rules';
import { BoardViewerService } from './board-viewer-service';

/**
 * Implementation of the draft module, behind its interface
 * (`BoardAttachmentService`): how a member's draft is read, which one a
 * message may claim, whether its holder can still attach, and how one is
 * discarded (ADR-0034). Nothing outside the module imports this; the
 * module's adapter for the job runner (`boardReencodeJob`) is inside it.
 *
 * A draft is read as what its holder holds
 * (`BoardAttachmentRepository.findDraftOf`), or by its id once its
 * re-encode settles (`findDraftById`). Both are built from the repository's
 * one definition of a draft, so "not yet posted" is spelled nowhere here.
 */

const NOT_ON_REPLY_MESSAGE = 'A reply can’t carry an attachment. Start a new message in the topic.';
const DRAFT_GONE_MESSAGE = 'That attachment is no longer waiting. Attach the file again.';
const PROCESSING_MESSAGE = 'Wait until the attachment has finished processing.';
const FAILED_MESSAGE = 'The attachment could not be processed. Remove it, then post.';

/** The draft a member holds when it is the attachment named, or `null`. */
export const heldBoardDraft = async (
  holderId: string,
  attachmentId: string
): Promise<BoardAttachmentRecord | null> => {
  const draft = await BoardAttachmentRepository.findDraftOf(holderId);

  return draft?.id === attachmentId ? draft : null;
};

/** The draft a member may post with a message. See `BoardAttachmentService.postable`. */
export const postableBoardDraft = async (
  { id: viewerId, attaches }: BoardViewer,
  attachmentId: string,
  parentId: string | null
): Promise<BoardAttachmentRecord> => {
  if (attaches === 'never') {
    throw draftRefusal(MAY_NOT_ATTACH_MESSAGE);
  }

  if (parentId !== null) {
    throw draftRefusal(NOT_ON_REPLY_MESSAGE);
  }

  const draft = await heldBoardDraft(viewerId, attachmentId);
  if (draft === null) {
    throw new BoardRuleError('NOT_FOUND', DRAFT_GONE_MESSAGE);
  }

  const { state } = attachmentStateOf(draft);
  if (state !== 'ready') {
    throw draftRefusal(state === 'processing' ? PROCESSING_MESSAGE : FAILED_MESSAGE);
  }

  return draft;
};

/** Whether a draft's re-encode is in flight: its files are still being written. */
export const isBoardDraftInFlight = (draft: BoardAttachmentRecord): boolean =>
  attachmentStateOf(draft).state === 'processing';

/**
 * Delete a draft, then every file it has, and say whether it was deleted. A
 * draft a message claimed in the meantime is that message's attachment now:
 * it stays, with its files. The files go only once the draft is gone, and a
 * file that could not be deleted is logged: the draft is discarded all the
 * same.
 */
export const discardBoardDraft = async (draft: BoardAttachmentRecord): Promise<boolean> => {
  if (!(await BoardAttachmentRepository.removeDraft(draft.id))) {
    return false;
  }

  await boardAttachmentCleanup(
    () => attachmentStore.deletePrivate([...attachmentFileKeys(draft), draft.uploadKey]),
    'deleting a discarded draft’s files'
  );

  return true;
};

/**
 * Whether a member can attach, as their account and member row are stored
 * now. The rule is the one the viewer's `attaches` is derived from
 * (`BoardViewerService`), so the two cannot disagree. An account that is no
 * longer stored cannot.
 *
 * The answer is read, not claimed: a moderator who lets the member attach
 * again between this read and the discard that follows it does not stop the
 * discard. The member then uploads the file again; nothing they could not
 * post is ever kept by it.
 */
const canHolderAttach = async (holderId: string): Promise<boolean> => {
  const user = await UserRepository.findById(holderId);
  if (user === null) {
    return false;
  }

  const { attaches } = await BoardViewerService.resolve(user);

  return attaches !== 'never';
};

/** The work behind `BoardAttachmentService.discardIfHolderCannotAttach`. */
export const discardBoardDraftIfHolderCannotAttach = (holderId: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const draft = await BoardAttachmentRepository.findDraftOf(holderId);
    if (draft !== null && !isBoardDraftInFlight(draft) && !(await canHolderAttach(holderId))) {
      await discardBoardDraft(draft);
    }
  }, 'discarding the draft of a member who can no longer attach');

/**
 * What becomes of a draft once its re-encode has settled, ready or failed.
 * A draft whose holder could no longer attach was left while its re-encode
 * was in flight, since its files were still being written. They are all
 * written now, so it is discarded with them, unless its holder can attach
 * after all. An attachment a message carries is no draft, and is left.
 * Never throws: it follows the write that recorded the outcome.
 */
export const settleBoardDraft = (attachmentId: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const draft = await BoardAttachmentRepository.findDraftById(attachmentId);
    if (draft !== null && !(await canHolderAttach(draft.authorId))) {
      await discardBoardDraft(draft);
    }
  }, 'discarding a settled draft whose holder can no longer attach');
