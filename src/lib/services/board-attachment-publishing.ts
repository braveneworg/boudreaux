/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { isBoardMessagePublic } from '@/lib/board/board-see-message';
import type { BoardMessageStanding } from '@/lib/board/board-see-message';
import { isRemovedFromBoard } from '@/lib/board/board-standing';
import { attachmentFileKeys } from '@/lib/community/attachment-state';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import type { BoardAttachmentRecord } from '@/lib/types/domain/board-attachment';

import { answeredYes, boardAttachmentCleanup } from './board-attachment-cleanup';

/**
 * Implementation of the attachment files module, behind its interface
 * (`BoardAttachmentFiles`): the one order a write that shows a message
 * keeps (ADR-0034), and what is read afresh to decide whether files stay.
 * Nothing outside the module imports this.
 */

/** When the files published for a write stay, and how the log names the take-back. */
interface TakeBackRule<Written> {
  /** Whether what the write answered is public. The files stay then, and nothing is read. */
  madePublic: (written: Written) => boolean;
  /** Whether what the write was to show is public, as stored now. */
  isPublicNow: () => Promise<boolean>;
  /** That read, as the log names it: "… failed". */
  reading: string;
  /** The take-back, as the log names it: "… failed". */
  takingBack: string;
}

/**
 * Run a write that shows messages with their files on the CDN first, so no
 * reader is sent an attachment that is not there yet: a failed publish
 * fails the write before it runs. The files come off again when the write
 * failed, or did not make public what it was to, unless that is public all
 * the same: another request may have made the same change first, and the
 * write can go through while what follows it fails. So it is read afresh,
 * since
 * what is in hand is from before the write. When it cannot be read the
 * files come off: a message that will not play is the lesser fault than a
 * file left public that nobody may see.
 *
 * The take-back never throws. A failure of it, or of its read, is logged,
 * and the caller is answered what the write answered or failed with.
 */
const publishedAround = async <Written>(
  keys: string[],
  write: () => Promise<Written>,
  { madePublic, isPublicNow, reading, takingBack }: TakeBackRule<Written>
): Promise<Written> => {
  const takeBackUnlessPublic = (): Promise<void> =>
    boardAttachmentCleanup(async () => {
      const isPublic = await answeredYes(isPublicNow, reading);
      if (!isPublic) {
        await attachmentStore.unpublish(keys);
      }
    }, takingBack);

  await attachmentStore.publish(keys);

  let written: Written;
  try {
    written = await write();
  } catch (error) {
    await takeBackUnlessPublic();
    throw error;
  }

  if (!madePublic(written)) {
    await takeBackUnlessPublic();
  }

  return written;
};

/** Whether there is a message, and anyone may see it. */
const isAPublicMessage = (message: BoardMessageStanding | null): boolean =>
  message !== null && isBoardMessagePublic(message);

/** Whether the attachment is, as stored now, on a message anyone can see. */
const isOnAPublicMessage = async (attachmentId: string): Promise<boolean> => {
  const attachment = await BoardAttachmentRepository.findById(attachmentId);
  if (!attachment || attachment.messageId === null) {
    return false;
  }

  return isAPublicMessage(await BoardMessageRepository.findById(attachment.messageId));
};

/** Whether the user is, as stored now, a member and not removed from the board. */
const isBackOnTheBoard = async (userId: string): Promise<boolean> => {
  const member = await BoardMemberRepository.findByUserId(userId);

  return member !== null && !isRemovedFromBoard(member);
};

/**
 * Run the write that shows one attachment's message, a post or an approval,
 * with its files published around it. They stay when the write answered a
 * public message, and otherwise when the attachment is on one all the same:
 * of two requests that make one message public, the one that lost must not
 * take away what the other published.
 */
export const withMessageFilesPublished = <Message extends BoardMessageStanding | null>(
  attachment: BoardAttachmentRecord,
  write: () => Promise<Message>
): Promise<Message> =>
  publishedAround(attachmentFileKeys(attachment), write, {
    madePublic: isAPublicMessage,
    isPublicNow: () => isOnAPublicMessage(attachment.id),
    reading: 'reading whether an attachment’s message is public',
    takingBack: 'taking back an attachment’s files',
  });

/**
 * Run the write that shows a removed member's messages again with these
 * files, the ones of their approved messages, published around it. They
 * stay when the write went through, and otherwise when the member is back
 * on the board all the same: the write can go through while what follows
 * it fails.
 */
export const withMemberFilesPublished = (
  userId: string,
  keys: string[],
  restore: () => Promise<void>
): Promise<void> =>
  publishedAround(keys, restore, {
    madePublic: () => true,
    isPublicNow: () => isBackOnTheBoard(userId),
    reading: 'reading whether a member is back on the board',
    takingBack: 'taking back a member’s files after a failed restore',
  });
