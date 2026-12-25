/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardAttaches } from '@/lib/constants/board-attachments';
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { isAdminRole } from '@/lib/utils/roles';

/**
 * A member's standing (`CONTEXT.md`): what a user is to the message board
 * right now, as one value, derived here and nowhere else from their account
 * and their member row. The viewer and a member someone names are read by
 * the same rule, so the two cannot disagree.
 *
 * Nothing here reads or writes: `BoardViewerService` reads the session's
 * user, `storedBoardStandingOf` a stored one, and `BoardStandingService`
 * makes every change of standing.
 */

/**
 * What a user is to the board. Each outranks the ones after it, and the
 * order is stated once, in `RUNGS`:
 *
 * - `removed`: a removed member. They read, and take no part.
 * - `admin`: an admin, by their site role. They moderate and attach without
 *   the board's leave.
 * - `moderator`: a board moderator.
 * - `exempt`: a member who can attach and is exempt from approval.
 * - `attaching`: a member a moderator let attach; what they attach is held.
 * - `plain`: a member with nothing more.
 */
export type BoardStanding = 'removed' | 'admin' | 'moderator' | 'exempt' | 'attaching' | 'plain';

/** What standing reads of an account: its site role. */
export interface BoardAccount {
  role?: string | null;
}

/** What the board reads of a session's user. */
export interface BoardSessionUser extends BoardAccount {
  id: string;
  username?: string | null;
}

/** A user's member row; `null` for one who never needed a row. */
type MemberRow = BoardMemberRecord | null;

/**
 * Whether a member's row says a moderator removed them. It outranks
 * everything else their account and row say.
 */
export const isRemovedFromBoard = (member: MemberRow): boolean =>
  member !== null && member.removedAt !== null;

/**
 * Whether a member's row holds the board's moderator role, whatever
 * outranks it: an admin can only take back a role the row holds.
 */
export const holdsModeratorRole = (member: MemberRow): boolean => member?.role === 'MODERATOR';

/**
 * Whether a member's row holds a moderator's leave to attach, whatever
 * outranks it: a moderator can only take back a leave the row holds.
 */
export const holdsLeaveToAttach = (member: MemberRow): boolean =>
  member !== null && member.attachAllowedAt !== null;

/** An exemption counts only on a leave to attach: alone it lets them attach nothing. */
const holdsExemption = (member: MemberRow): boolean =>
  holdsLeaveToAttach(member) && member?.attachExemptAt !== null;

/**
 * The precedence. The first standing that holds is the answer, so what a
 * row holds under it decides nothing until what outranks it is gone: the
 * leaves of a removed member stay on their row, and return when an admin
 * lets them back.
 */
const RUNGS: ReadonlyArray<
  readonly [BoardStanding, (account: BoardAccount, member: MemberRow) => boolean]
> = [
  ['removed', (_account, member) => isRemovedFromBoard(member)],
  ['admin', ({ role }) => isAdminRole(role)],
  ['moderator', (_account, member) => holdsModeratorRole(member)],
  ['exempt', (_account, member) => holdsExemption(member)],
  ['attaching', (_account, member) => holdsLeaveToAttach(member)],
];

/**
 * The standing of a user, from their account and their member row.
 *
 * @param member - Their member row, as read at the moment that counts;
 *   `null` for a user who never needed one.
 */
export const boardStandingOf = (account: BoardAccount, member: MemberRow): BoardStanding =>
  RUNGS.find(([, holds]) => holds(account, member))?.[0] ?? 'plain';

/** Whether one of this standing attaches, and whether what they attach is held. */
export const boardAttachesOf = (standing: BoardStanding): BoardAttaches => {
  switch (standing) {
    case 'admin':
    case 'moderator':
    case 'exempt':
      return 'freely';
    case 'attaching':
      return 'held';
    case 'removed':
    case 'plain':
      return 'never';
  }
};

/** The standings that approve, remove and let attach. */
const MODERATES: ReadonlySet<BoardStanding> = new Set(['admin', 'moderator']);

/**
 * The session's user as the board sees them: their standing, in the flags a
 * page and the services read. A manager approves nothing here.
 *
 * `isAdmin` is the account's site role and not a standing: it links the
 * site's admin pages, which the site gates. What the board lets an admin do
 * is asked with {@link isBoardAdmin}.
 */
export const boardViewerOf = (
  { id, username, role }: BoardSessionUser,
  member: MemberRow
): BoardViewer => {
  const standing = boardStandingOf({ role }, member);

  return {
    id,
    username: username ?? null,
    isAdmin: isAdminRole(role),
    isModerator: MODERATES.has(standing),
    isRemoved: standing === 'removed',
    attaches: boardAttachesOf(standing),
  };
};

/**
 * Whether a viewer's standing is `admin`: an admin by their site role whom
 * no moderator removed. Only they exempt a member from approval.
 */
export const isBoardAdmin = ({ isAdmin, isModerator }: BoardViewer): boolean =>
  isAdmin && isModerator;
