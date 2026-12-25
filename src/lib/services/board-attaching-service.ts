/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { boardStandingOf } from '@/lib/board/board-standing';
import type { BoardStanding } from '@/lib/board/board-standing';
import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import type { BoardAttachingRow, BoardViewer } from '@/lib/types/domain/board';

import { assertModerator } from './board-rules';

/**
 * The standings of a member who attaches by a moderator's leave alone. A
 * moderator and an admin attach without it, and a member removed from the
 * board not at all, so none of them is listed, whatever their row still
 * says.
 */
const ATTACHES_BY_LEAVE: ReadonlySet<BoardStanding> = new Set(['attaching', 'exempt']);

/**
 * Who may attach video and audio to a message (ADR-0034), as a moderator
 * reads it. A moderator lets a member attach and takes that back, and an
 * admin exempts them from approval: `BoardStandingService` makes each of
 * those changes.
 */
export class BoardAttachingService {
  /**
   * The members who attach because a moderator let them, the most recently
   * let first. Moderators only.
   */
  static async list(viewer: BoardViewer): Promise<BoardAttachingRow[]> {
    assertModerator(viewer);

    const members = await BoardMemberRepository.findAllowedToAttach();

    return members
      .map((member) => ({ member, standing: boardStandingOf(member.user, member) }))
      .filter(({ standing }) => ATTACHES_BY_LEAVE.has(standing))
      .map(({ member: { userId, user }, standing }) => ({
        userId,
        username: user.username,
        exempt: standing === 'exempt',
      }));
  }
}
