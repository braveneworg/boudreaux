/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BOARD_ANNOUNCEMENT_LIMIT } from '@/lib/constants/board';
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import { BoardModerationRepository } from '@/lib/repositories/board-moderation-repository';
import { SmsBlastRepository } from '@/lib/repositories/sms-blast-repository';
import type { BoardViewer, BoardViewerState } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { isAdminRole } from '@/lib/utils/roles';

/** What the board reads of a session's user. */
export interface BoardSessionUser {
  id: string;
  username?: string | null;
  role?: string | null;
}

/**
 * How a user who is not removed attaches. A moderator attaches freely. A
 * member attaches once a moderator has let them, and what they attach is
 * held unless an admin exempted them: an exemption alone lets them attach
 * nothing.
 */
const attachesOf = (isModerator: boolean, member: BoardMemberRecord | null): BoardAttaches => {
  if (isModerator) {
    return 'freely';
  }

  if (member === null || member.attachAllowedAt === null) {
    return 'never';
  }

  return member.attachExemptAt === null ? 'held' : 'freely';
};

/**
 * A user as the board sees them, from their account and their member row. An
 * admin moderates by their site role; anyone else by the moderator role on
 * their row. A manager approves submissions and moderates nothing here. A
 * removed member moderates nothing and attaches nothing, whatever their row
 * says.
 */
const viewerFrom = (
  { id, username, role }: BoardSessionUser,
  member: BoardMemberRecord | null
): BoardViewer => {
  const isAdmin = isAdminRole(role);
  const isRemoved = member !== null && member.removedAt !== null;
  const isModerator = !isRemoved && (isAdmin || member?.role === 'MODERATOR');

  return {
    id,
    username: username ?? null,
    isAdmin,
    isModerator,
    isRemoved,
    attaches: isRemoved ? 'never' : attachesOf(isModerator, member),
  };
};

/**
 * Who is looking at the board (ADR-0032), and the counts their page shows.
 * The member row is read on every request, so a role or a removal holds from
 * the member's next request without their signing out.
 */
export class BoardViewerService {
  /** The signed-in user as the board sees them. */
  static async resolve(user: BoardSessionUser): Promise<BoardViewer> {
    return viewerFrom(user, await BoardMemberRepository.findByUserId(user.id));
  }

  /**
   * What the page is told about its viewer. A guest has no unread
   * announcements; only a moderator is told how many messages are held.
   * The unread count stops at what the announcements view lists, so the
   * badge never promises more than opening it shows.
   */
  static async state(user: BoardSessionUser | null): Promise<BoardViewerState> {
    if (user === null) {
      return { viewer: null, unreadAnnouncements: 0, heldMessages: 0 };
    }

    const member = await BoardMemberRepository.findByUserId(user.id);
    const viewer = viewerFrom(user, member);
    const [unread, heldMessages] = await Promise.all([
      SmsBlastRepository.countSince(member?.announcementsReadAt ?? null),
      viewer.isModerator ? BoardModerationRepository.countHeld() : 0,
    ]);

    return {
      viewer,
      unreadAnnouncements: Math.min(unread, BOARD_ANNOUNCEMENT_LIMIT),
      heldMessages,
    };
  }
}
