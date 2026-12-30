/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardViewerOf } from '@/lib/board/board-standing';
import type { BoardSessionUser } from '@/lib/board/board-standing';
import { BOARD_ANNOUNCEMENT_LIMIT } from '@/lib/constants/board';
import { BoardArchiveRepository } from '@/lib/repositories/board-archive-repository';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import type { BoardViewer, BoardViewerState } from '@/lib/types/domain/board';

/**
 * Who is looking at the board (ADR-0032), and the counts their page goes by.
 * The member row is read on every request, so a role or a removal holds from
 * the member's next request without their signing out. What the row and the
 * account make of them is their standing's to say (`boardViewerOf`).
 */
export class BoardViewerService {
  /** The signed-in user as the board sees them. */
  static async resolve(user: BoardSessionUser): Promise<BoardViewer> {
    return boardViewerOf(user, await BoardMemberRepository.findByUserId(user.id));
  }

  /**
   * What the page is told about its viewer. A guest has no unread
   * announcements, and starts no topic, so is told of no archived category; only a moderator is told how many messages are held.
   * The unread count stops at what the announcements view lists. No page
   * shows the number: the view asks only whether any is unread.
   */
  static async state(user: BoardSessionUser | null): Promise<BoardViewerState> {
    if (user === null) {
      return { viewer: null, unreadAnnouncements: 0, heldMessages: 0, archivedCategories: [] };
    }

    const member = await BoardMemberRepository.findByUserId(user.id);
    const viewer = boardViewerOf(user, member);
    const [unread, heldMessages, archived] = await Promise.all([
      SmsBlastRepository.countSince(member?.announcementsReadAt ?? null),
      viewer.isModerator ? BoardModerationRepository.countHeld() : 0,
      BoardArchiveRepository.findArchivedPicks(),
    ]);

    return {
      viewer,
      unreadAnnouncements: Math.min(unread, BOARD_ANNOUNCEMENT_LIMIT),
      heldMessages,
      archivedCategories: [...archived.categories],
    };
  }
}
