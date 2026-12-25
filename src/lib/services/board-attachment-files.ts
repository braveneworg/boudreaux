/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardMessagePublic } from '@/lib/board/board-see-message';
import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type {
  BoardAttachmentRecord,
  BoardAttachmentView,
} from '@/lib/types/domain/board-attachment';
import type {
  BoardMessageWithAuthorRecord,
  CreateBoardMessageData,
} from '@/lib/types/domain/board-records';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { withMemberFilesPublished, withMessageFilesPublished } from './board-attachment-publishing';
import { boardAttachmentViewOf } from './board-attachment-views';

/** A message as it was written, with its attachment as a reader plays it. */
export interface BoardMessageWithAttachment<Message = BoardMessageWithAuthorRecord> {
  message: Message;
  /** `null` for a message that carries none, and for one whose attachment was deleted. */
  attachment: BoardAttachmentView | null;
}

const keysOf = (attachments: BoardAttachmentRecord[]): string[] =>
  attachments.flatMap((attachment) => attachmentFileKeys(attachment));

/** The attachment a message was posted with, or `null`. */
const attachmentOf = async (messageId: string): Promise<BoardAttachmentRecord | null> => {
  const [attachment] = await BoardAttachmentRepository.findByMessageIds([messageId]);

  return attachment ?? null;
};

/**
 * Delete an attachment and every file it has. The files go only once the
 * attachment is gone, so one that could not be deleted still plays. Never
 * throws: it follows a removal that is already written.
 */
const discard = (attachment: BoardAttachmentRecord): Promise<void> =>
  boardAttachmentCleanup(async () => {
    await BoardAttachmentRepository.remove(attachment.id);
    await attachmentStore.deletePrivate([...attachmentFileKeys(attachment), attachment.uploadKey]);
  }, 'discarding an attachment');

/**
 * Where the files of a posted attachment are (ADR-0034): on the CDN only
 * while its message is public. This class is the module's interface for
 * the four writes that change who may see a message. A caller states what
 * happened to a message or to the member who wrote it, and hands over the
 * write that makes it so; the module runs the write and decides where the
 * files sit, and what a reader plays them from.
 *
 * A write that shows a message has the files on the CDN first, so no reader
 * is sent an attachment that is not there yet, and they come off again
 * unless the message is public once the write is over, read afresh
 * (`board-attachment-publishing.ts`). A write that hides one is followed by
 * taking them off. What follows a write that went through is best effort:
 * a storage failure is logged, and the write stands. Nothing sweeps files
 * a failure left behind.
 *
 * The module owns an attachment from the moment a message claims its draft.
 * Before that it is the draft module's (`BoardAttachmentService`). The
 * board address a message that is not public plays from asks
 * `boardAttachmentFileUrl` (`board-attachment-file.ts`), which is this
 * module's too.
 */
export class BoardAttachmentFiles {
  /**
   * A member posts a message, with the draft they attached when there is
   * one: the write that stores the message claims the draft. A message that
   * is public at once has its files published first. They are taken back
   * if it could not be stored, or was stored as anything but public, unless
   * the draft is on a public message all the same: of two requests that
   * post one draft, the one that lost must not take away what the other
   * published. A held message's files stay private.
   *
   * @param draft - The draft the member may post
   *   (`BoardAttachmentService.postable`), or `null`.
   * @throws What the store or the write failed with; nothing is stored when
   *   the files could not be published.
   */
  static async messagePosted(
    data: CreateBoardMessageData,
    draft: BoardAttachmentRecord | null
  ): Promise<BoardMessageWithAttachment> {
    if (draft === null) {
      return { message: await BoardMessageRepository.create(data), attachment: null };
    }

    const store = (): Promise<BoardMessageWithAuthorRecord> =>
      BoardMessageRepository.create(data, draft.id);
    // A message is stored not hidden: only its author's removal hides one,
    // and the write refuses a removed author.
    const isPublicAtOnce = isBoardMessagePublic({ ...data, hiddenAt: null });
    const message = isPublicAtOnce ? await withMessageFilesPublished(draft, store) : await store();

    return { message, attachment: boardAttachmentViewOf(draft, message) };
  }

  /**
   * A moderator approves a held message. Its attachment's files are on the
   * CDN before the approval is written, so nothing is approved without
   * them, and they come off again unless the message became public, by this
   * approval or by another moderator's that came first.
   *
   * @param approve - The write of the approval; it answers the message as
   *   written, or `null` when it was not held any more.
   * @returns What the write answered, with no attachment beside `null`.
   * @throws What the store or the write failed with; no approval is written
   *   when the files could not be published.
   */
  static async messageApproved(
    messageId: string,
    approve: () => Promise<BoardMessageWithAuthorRecord | null>
  ): Promise<BoardMessageWithAttachment<BoardMessageWithAuthorRecord | null>> {
    const attachment = await attachmentOf(messageId);
    if (attachment === null) {
      return { message: await approve(), attachment: null };
    }

    const message = await withMessageFilesPublished(attachment, approve);

    return {
      message,
      attachment: message === null ? null : boardAttachmentViewOf(attachment, message),
    };
  }

  /**
   * A moderator removes a held message: its attachment and every file it
   * has are deleted once the removal is written. Deleting them is best
   * effort: a failure is logged and the removal stands.
   *
   * @param remove - The write of the removal; it answers the message as
   *   written, or `null` when it was not held any more. A message decided
   *   already keeps its attachment.
   * @returns What the write answered, with no attachment: there is none to
   *   play any more.
   * @throws What the write failed with; nothing is deleted then.
   */
  static async messageRemoved(
    messageId: string,
    remove: () => Promise<BoardMessageWithAuthorRecord | null>
  ): Promise<BoardMessageWithAttachment<BoardMessageWithAuthorRecord | null>> {
    const attachment = await attachmentOf(messageId);
    const message = await remove();
    if (message !== null && attachment !== null) {
      await discard(attachment);
    }

    return { message, attachment: null };
  }

  /**
   * A moderator removes a member from the board: the removal hides every
   * message of theirs, so the files of their attachments come off the CDN
   * once it is written. Taking them off is best effort: a storage failure
   * is logged and the removal stands. Their draft is the draft module's to
   * discard.
   *
   * @param remove - The write that removes the member.
   * @throws What the removal failed with; no file is touched then.
   */
  static async memberRemoved(userId: string, remove: () => Promise<void>): Promise<void> {
    await remove();
    await boardAttachmentCleanup(async () => {
      const attachments = await BoardAttachmentRepository.findApprovedByAuthor(userId);
      await attachmentStore.unpublish(keysOf(attachments));
    }, 'taking a removed member’s files off the CDN');
  }

  /**
   * An admin lets a removed member back: the files of their approved
   * messages go back on the CDN first, so no message shows again without
   * its attachment. They come off again if letting them back failed, unless
   * the member is back all the same: the write that shows their messages
   * can go through while what follows it fails.
   *
   * @param restore - The write that shows the member's messages again.
   * @throws What the store or the write failed with; nothing is restored
   *   when the files could not be published.
   */
  static async memberLetBack(userId: string, restore: () => Promise<void>): Promise<void> {
    const keys = keysOf(await BoardAttachmentRepository.findApprovedByAuthor(userId));

    await withMemberFilesPublished(userId, keys, restore);
  }

  /**
   * The attachment each of these messages was posted with, by message id,
   * as a reader plays it: from the CDN for a public message, and otherwise
   * from the board address that asks who is reading. Only a message that
   * starts a thread can carry one, so a list of replies costs no read.
   */
  static async viewsFor(
    messages: BoardMessageWithAuthorRecord[]
  ): Promise<Map<string, BoardAttachmentView>> {
    const starters = new Map(
      messages.filter(({ parentId }) => parentId === null).map((message) => [message.id, message])
    );
    const attachments = await BoardAttachmentRepository.findByMessageIds([...starters.keys()]);

    return new Map(
      attachments.flatMap((attachment): Array<[string, BoardAttachmentView]> => {
        const message = starters.get(attachment.messageId ?? '');
        const view = message === undefined ? null : boardAttachmentViewOf(attachment, message);

        return message === undefined || view === null ? [] : [[message.id, view]];
      })
    );
  }
}
