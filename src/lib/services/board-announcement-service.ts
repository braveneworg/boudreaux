/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BOARD_ANNOUNCEMENT_LIMIT } from '@/lib/constants/board';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import type { BoardAnnouncement, BoardViewer } from '@/lib/types/domain/board';
import { stripSmsOptOutLine } from '@/lib/utils/sms-blast-message';

/**
 * The board's announcements (ADR-0032): every message an admin sent to the
 * SMS subscribers, read-only. A member is shown what was written, without
 * the SMS opt-out line, who sent it, or how many phones it reached.
 */
export class BoardAnnouncementService {
  /**
   * The most recent announcements, newest first. One is unread when it was
   * sent after the member last opened the announcements.
   */
  static async list({ id }: BoardViewer): Promise<BoardAnnouncement[]> {
    const [member, blasts] = await Promise.all([
      BoardMemberRepository.findByUserId(id),
      SmsBlastRepository.findRecent(BOARD_ANNOUNCEMENT_LIMIT),
    ]);
    const readAt = member?.announcementsReadAt ?? null;

    return blasts.map(({ id: blastId, message, createdAt }) => ({
      id: blastId,
      message: stripSmsOptOutLine(message),
      sentAt: createdAt.toISOString(),
      unread: readAt === null || createdAt > readAt,
    }));
  }

  /** Record that the member opened the announcements at `now`: none is unread after. */
  static async markRead({ id }: BoardViewer, now: Date = new Date()): Promise<void> {
    await BoardMemberRepository.markAnnouncementsRead(id, now);
  }
}
