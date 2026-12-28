/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { BoardMemberRepository } from '@/lib/repositories/board-member-repository';
import type { BoardMemberRow, BoardViewer } from '@/lib/types/domain/board';
import type { BoardMemberWithUserRecord } from '@/lib/types/domain/board-records';

import { assertModerator } from './board-rules';

/** A stored member with their username, as a list shows them. */
const toMemberRow = ({
  userId,
  role,
  removedAt,
  user,
}: BoardMemberWithUserRecord): BoardMemberRow => ({
  userId,
  username: user.username,
  role,
  removedAt: removedAt?.toISOString() ?? null,
});

/**
 * Who moderates the board and who was removed from it (ADR-0032). A
 * moderator is a board role, apart from the site role.
 * `BoardStandingService` makes each change to a role or a removal.
 */
export class BoardMemberService {
  /**
   * Every moderator and every removed member, as an admin reads them: the
   * removed first, then the moderators by name. The admin layout decides
   * that it is an admin who reads.
   */
  static async list(): Promise<BoardMemberRow[]> {
    return (await BoardMemberRepository.findModeratorsAndRemoved()).map(toMemberRow);
  }

  /** Every removed member, the most recently removed first. Moderators only. */
  static async listRemoved(viewer: BoardViewer): Promise<BoardMemberRow[]> {
    assertModerator(viewer);

    const members = await BoardMemberRepository.findModeratorsAndRemoved();

    return members.filter(({ removedAt }) => removedAt !== null).map(toMemberRow);
  }
}
