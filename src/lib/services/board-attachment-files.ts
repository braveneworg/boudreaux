/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { BoardTopicRepository } from '@/lib/repositories/board-topic-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardAttachmentView } from '@/lib/types/domain/board-attachment';
import type {
  BoardMessageWithAuthorRecord,
  BoardTopicWithCreatorRecord,
  CreateBoardMessageData,
  CreateBoardTopicData,
} from '@/lib/types/domain/board-records';

import { boardAttachmentCleanup } from './board-attachment-cleanup';
import { withMemberFilesPublished } from './board-attachment-publishing';
import { boardAttachmentViewOf } from './board-attachment-views';
import {
  approvedKeysOf,
  claimsOf,
  discardMedia,
  mediaOf,
  storedWithFiles,
  withMediaPublished,
  withMediaViews,
} from './board-message-media';

import type { BoardMessageContent } from './board-message-content';
import type { BoardMessageWithMedia, PostedMedia } from './board-message-media';

/**
 * Where the files of a posted attachment and of a message's pictures are
 * (ADR-0034, ADR-0039): on the CDN only while the message is public. This
 * class is the module's interface for the writes that change who may see a
 * message. A caller states what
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
   * @param media - The draft the member may post
   *   (`BoardAttachmentService.postable`), if any, and the pictures its body
   *   names (`BoardPictureService.postable`), all claimed and published by
   *   the same rule.
   * @throws What the store or the write failed with; nothing is stored when
   *   the files could not be published.
   */
  static async messagePosted(
    data: CreateBoardMessageData,
    media: PostedMedia
  ): Promise<BoardMessageWithMedia> {
    const { attachmentId, pictures } = claimsOf(media);
    const message = await storedWithFiles(data, media, () =>
      BoardMessageRepository.create(data, attachmentId, pictures)
    );

    return withMediaViews(message, media);
  }

  /**
   * A member starts a topic with a description. The description is a
   * message, and its files follow {@link BoardAttachmentFiles.messagePosted}'s
   * rule around the one write that stores both.
   *
   * @returns The topic as stored.
   * @throws What the store or the write failed with; neither is stored then.
   */
  static async topicStarted(
    topic: CreateBoardTopicData,
    { words, media }: BoardMessageContent
  ): Promise<BoardTopicWithCreatorRecord> {
    const description = await storedWithFiles({ ...words, authorId: topic.creatorId }, media, () =>
      BoardTopicRepository.createWithDescription(topic, { ...words, ...claimsOf(media) })
    );

    return description.topic;
  }

  /**
   * A moderator approves a held message. The files of its media are on the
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
  ): Promise<BoardMessageWithMedia<BoardMessageWithAuthorRecord | null>> {
    const media = await mediaOf(messageId);

    return withMediaViews(await withMediaPublished(media, approve), media);
  }

  /**
   * A moderator removes a held message: its attachment, its pictures and
   * every file they have are deleted once the removal is written. Deleting them is best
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
  ): Promise<BoardMessageWithMedia<BoardMessageWithAuthorRecord | null>> {
    const media = await mediaOf(messageId);
    const message = await remove();
    if (message !== null) {
      await discardMedia(media);
    }

    return { message, attachment: null, pictures: [] };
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
      await attachmentStore.unpublish(await approvedKeysOf(userId));
    }, 'taking a removed member’s files off the CDN');
  }

  /**
   * A moderator lets a removed member back: the files of their approved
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
    await withMemberFilesPublished(userId, await approvedKeysOf(userId), restore);
  }

  /**
   * Who posted a message a moderator let everyone see, when it carries an
   * attachment or a picture; `null` for any other message.
   */
  static async authorOfApprovedMedia(messageId: string): Promise<string | null> {
    const message = await BoardMessageRepository.findById(messageId);
    if (message === null || message.status !== 'APPROVED') {
      return null;
    }

    const { attachment, pictures } = await mediaOf(messageId);

    return attachment !== null || pictures.length > 0 ? message.authorId : null;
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
