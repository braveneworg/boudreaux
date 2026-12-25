/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import type { BoardMemberRow } from '@/lib/types/domain/board';

/**
 * Who moderates the board and who was removed from it (ADR-0032), as an
 * admin reads them. A moderator is a board role, apart from the site role:
 * a manager can hold it too. The action gate decides that it is an admin
 * who reads; `BoardStandingService` makes each change to a role or a
 * removal.
 */
export class BoardMemberService {
  /** Every moderator and every removed member: the removed first, then the moderators by name. */
  static async list(): Promise<BoardMemberRow[]> {
    const members = await BoardMemberRepository.findModeratorsAndRemoved();

    return members.map(({ userId, role, removedAt, user }) => ({
      userId,
      username: user.username,
      role,
      removedAt: removedAt?.toISOString() ?? null,
    }));
  }
}
