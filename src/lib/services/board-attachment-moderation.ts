/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { attachmentFileKeys, attachmentStateOf } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { canSeeBoardMessage } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';
import type { BoardMessageWithAuthorRecord } from '@/lib/types/domain/board-records';

import {
  answeredYes,
  boardAttachmentCleanup,
  takeBackUnlessPublic,
} from './board-attachment-cleanup';

/**
 * What moderation does to attachments (ADR-0034). The files of a message
 * anyone can see are on the CDN, and no others: approving a message puts
 * them there, and removing its author from the board takes them off. A
 * message a moderator removed loses its attachment for good.
 *
 * Everything here that follows a write is best effort: it logs and never
 * throws, so a storage failure cannot undo a decision already made.
 */

const keysOf = (attachments: BoardAttachmentRecord[]): string[] =>
  attachments.flatMap((attachment) => attachmentFileKeys(attachment));

/** The attachment a message was posted with, or `null`. */
export const boardAttachmentOf = async (
  messageId: string
): Promise<BoardAttachmentRecord | null> => {
  const [attachment] = await BoardAttachmentRepository.findByMessageIds([messageId]);

  return attachment ?? null;
};

/**
 * Run an approval with the message's attachment on the CDN first, so nothing
 * is approved without its files: a failed publish fails the approval before
 * it is written. The files come off again unless the message became public,
 * by this approval or by another moderator's that came first.
 *
 * @param approve - The write that approves the message; it answers the
 *   message as written, or `null` when it was not held any more.
 */
export const withBoardAttachmentPublished = async <T extends BoardMessageWithAuthorRecord | null>(
  attachment: BoardAttachmentRecord | null,
  approve: () => Promise<T>
): Promise<T> => {
  if (attachment === null) {
    return approve();
  }

  const keys = attachmentFileKeys(attachment);
  await attachmentStore.publish(keys);

  let message: T | null = null;
  try {
    message = await approve();

    return message;
  } finally {
    if (message === null || !canSeeBoardMessage(message, null)) {
      await takeBackUnlessPublic(attachment.id, keys);
    }
  }
};

/**
 * Delete an attachment and every file it has. The files go only once the
 * attachment is gone, so one that could not be deleted still plays.
 */
export const discardBoardAttachment = (attachment: BoardAttachmentRecord): Promise<void> =>
  boardAttachmentCleanup(async () => {
    await BoardAttachmentRepository.remove(attachment.id);
    await attachmentStore.deletePrivate([...attachmentFileKeys(attachment), attachment.uploadKey]);
  }, 'discarding an attachment');

/**
 * Discard the draft a member holds, if any: they can no longer post it. A
 * draft whose re-encode is in flight is left, since its files are still
 * being written and would outlive it; it cannot be posted either, and its
 * author can remove it once it has settled. A draft a message claimed in
 * the meantime is that message's attachment now, and keeps its files.
 */
export const discardBoardDraftOf = (userId: string): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const draft = await BoardAttachmentRepository.findDraftOf(userId);
    if (draft === null || attachmentStateOf(draft).state === 'processing') {
      return;
    }

    if (await BoardAttachmentRepository.removeDraft(draft.id)) {
      await attachmentStore.deletePrivate([...attachmentFileKeys(draft), draft.uploadKey]);
    }
  }, 'discarding a member’s draft');

/**
 * What follows removing a member from the board: the files of their
 * messages come off the CDN, since the messages are hidden, and their draft
 * is discarded.
 */
export const withdrawBoardAttachmentsOf = async (userId: string): Promise<void> => {
  await boardAttachmentCleanup(async () => {
    const attachments = await BoardAttachmentRepository.findApprovedByAuthor(userId);
    await attachmentStore.unpublish(keysOf(attachments));
  }, 'taking a removed member’s files off the CDN');
  await discardBoardDraftOf(userId);
};

/** Whether the member is, as stored now, on the board and not removed from it. */
const isOnTheBoard = async (userId: string): Promise<boolean> => {
  const member = await BoardMemberRepository.findByUserId(userId);

  return member !== null && member.removedAt === null;
};

/**
 * Let a member back with their attachments: the files of their approved
 * messages go back on the CDN first, so no message shows again without its
 * attachment. They come off again if letting them back failed, unless the
 * member is back all the same: the write that shows their messages can hold
 * while what follows it fails.
 *
 * @param restore - The write that shows the member's messages again.
 */
export const withBoardAttachmentsRepublished = async (
  userId: string,
  restore: () => Promise<void>
): Promise<void> => {
  const keys = keysOf(await BoardAttachmentRepository.findApprovedByAuthor(userId));
  await attachmentStore.publish(keys);

  try {
    await restore();
  } catch (error) {
    await boardAttachmentCleanup(async () => {
      const isBack = await answeredYes(
        () => isOnTheBoard(userId),
        'reading whether a member is back on the board'
      );
      if (!isBack) {
        await attachmentStore.unpublish(keys);
      }
    }, 'taking back a member’s files after a failed restore');
    throw error;
  }
};
