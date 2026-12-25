/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import { BoardAttachmentRepository } from '@/lib/repositories/board-attachment-repository';
import { BoardMessageRepository } from '@/lib/repositories/board-message-repository';
import { attachmentStore } from '@/lib/services/submission-attachment-store';
import { loggers } from '@/lib/utils/logger';

const logger = loggers.board;

const logFailure = (what: string, error: unknown): void => {
  logger.error(`[board attachments] ${what} failed`, {
    error: error instanceof Error ? error.message : String(error),
  });
};

/**
 * Run work that follows a write and must never fail it (ADR-0034): it logs
 * and never throws, so a storage failure cannot undo a decision already
 * made.
 *
 * @param what - The work, as the log names it: "… failed".
 */
export const boardAttachmentCleanup = async (
  work: () => Promise<void>,
  what: string
): Promise<void> => {
  try {
    await work();
  } catch (error) {
    logFailure(what, error);
  }
};

/**
 * What a check answers, or `false`, logged, when it cannot be made. It
 * decides whether files stay on the CDN, so in doubt they come off: a
 * message that will not play is the lesser fault than a file left public
 * that nobody may see.
 */
export const answeredYes = async (
  check: () => Promise<boolean>,
  what: string
): Promise<boolean> => {
  try {
    return await check();
  } catch (error) {
    logFailure(what, error);

    return false;
  }
};

/** Whether the attachment is, as stored now, on a message anyone can see. */
const isOnAPublicMessage = async (attachmentId: string): Promise<boolean> => {
  const attachment = await BoardAttachmentRepository.findById(attachmentId);
  if (!attachment || attachment.messageId === null) {
    return false;
  }

  const message = await BoardMessageRepository.findById(attachment.messageId);

  return message !== null && canSeeBoardMessage(message, null);
};

/**
 * Take an attachment's files back off the CDN after a write that was to
 * make its message public and did not, unless the message is public all the
 * same: another request may have posted the draft, or approved the message,
 * first. The attachment is read afresh, since the one in hand is from
 * before that write. Never throws.
 */
export const takeBackUnlessPublic = (attachmentId: string, keys: string[]): Promise<void> =>
  boardAttachmentCleanup(async () => {
    const isPublic = await answeredYes(
      () => isOnAPublicMessage(attachmentId),
      'reading whether an attachment’s message is public'
    );
    if (!isPublic) {
      await attachmentStore.unpublish(keys);
    }
  }, 'taking back an attachment’s files');
