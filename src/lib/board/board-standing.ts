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
 * makes every change of standing. A write asks whether its member is
 * removed once more, inside its own transaction (`claimWritingMember`),
 * since a row read before it began may be out of date by then.
 */

/**
 * What a user is to the board. Each outranks the ones after it, and the
 * order is stated once, in `PRECEDENCE`:
 *
 * - `removed`: a removed member. They read, and take no part.
 * - `admin`: an admin, by their site role. They moderate and attach without
 *   the board's leave.
 * - `moderator`: a board moderator.
 * - `exempt`: a super user: a member who can attach, and nothing they upload
 *   is held.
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

/** A user's member row as stored; `null` for one who never needed a row. */
type StoredMember = BoardMemberRecord | null;

/**
 * Whether a member's row says a moderator removed them. It outranks
 * everything else their account and row say.
 */
export const isRemovedFromBoard = (member: StoredMember): boolean =>
  member !== null && member.removedAt !== null;

/**
 * Whether a member's row holds the board's moderator role, whatever
 * outranks it: an admin can only take back a role the row holds.
 */
export const holdsModeratorRole = (member: StoredMember): boolean => member?.role === 'MODERATOR';

/**
 * Whether a member's row holds a moderator's leave to attach, whatever
 * outranks it: a moderator can only take back a leave the row holds.
 */
export const holdsLeaveToAttach = (member: StoredMember): boolean =>
  member !== null && member.attachAllowedAt !== null;

/** An exemption counts only on a leave to attach: alone it lets them attach nothing. */
const holdsExemption = (member: StoredMember): boolean =>
  holdsLeaveToAttach(member) && member?.attachExemptAt !== null;

/**
 * The precedence. The first standing that holds is the answer, so what a
 * row holds under it decides nothing until what outranks it is gone: the
 * leaves of a removed member stay on their row, and return when an admin
 * lets them back.
 */
const PRECEDENCE: ReadonlyArray<
  readonly [BoardStanding, (account: BoardAccount, member: StoredMember) => boolean]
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
export const boardStandingOf = (account: BoardAccount, member: StoredMember): BoardStanding =>
  PRECEDENCE.find(([, holds]) => holds(account, member))?.[0] ?? 'plain';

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
    default: {
      // Unreachable while every standing has a case above; a new one stops
      // this assignment compiling.
      const unhandled: never = standing;
      return unhandled;
    }
  }
};

/** The standings that approve, remove and let attach. */
const MODERATES: ReadonlySet<BoardStanding> = new Set(['admin', 'moderator']);

/**
 * The session's user as the board sees them: their standing, in the flags a
 * page and the services read. No site role but admin moderates here.
 *
 * `isAdmin` is the account's site role and not a standing: it links the
 * site's admin pages, which the site gates. What the board lets an admin do
 * is asked with {@link isBoardAdmin}.
 */
export const boardViewerOf = (
  { id, username, role }: BoardSessionUser,
  member: StoredMember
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
 * no moderator removed. Only they set the exemption of a member by name; a
 * moderator grants one with `make-super-user`.
 */
export const isBoardAdmin = ({ isAdmin, isModerator }: BoardViewer): boolean =>
  isAdmin && isModerator;

/**
 * A change that gives a member something, or removes them, which their
 * standing may not admit. Taking a leave or a role back is not one: that
 * asks what the row holds, and anyone's row may hold it.
 */
export type BoardStandingChange =
  'allow-attaching' | 'make-super-user' | 'grant-moderator' | 'remove-member';

const ALREADY_ATTACHES = 'That user can already attach.';

/**
 * The one table of refusals that follow from a standing: for each change,
 * the standings that do not admit it, in words written for whoever asked.
 * A standing a change does not name admits it.
 */
const REFUSALS: ReadonlyMap<BoardStandingChange, ReadonlyMap<BoardStanding, string>> = new Map([
  [
    'allow-attaching',
    new Map<BoardStanding, string>([
      ['removed', 'That user was removed from the board. An admin has to let them back first.'],
      ['admin', 'That user is an admin, who can already attach.'],
      ['moderator', 'That user is a moderator, who can already attach.'],
      ['exempt', ALREADY_ATTACHES],
      ['attaching', ALREADY_ATTACHES],
    ]),
  ],
  [
    'make-super-user',
    new Map<BoardStanding, string>([
      ['removed', 'That member was removed from the board. An admin has to let them back first.'],
    ]),
  ],
  [
    'grant-moderator',
    new Map<BoardStanding, string>([
      ['removed', 'That user was removed from the board. Let them back first.'],
      ['admin', 'That user is an admin, who can already moderate the board.'],
      ['moderator', 'That user is already a moderator.'],
    ]),
  ],
  [
    'remove-member',
    new Map<BoardStanding, string>([
      ['admin', 'An admin can’t be removed from the board.'],
      [
        'moderator',
        'A moderator can’t be removed from the board. An admin has to take the role away first.',
      ],
    ]),
  ],
]);

/**
 * Why a change cannot be made to one of this standing, in words to show as
 * they are, or `null` when it can.
 */
export const boardStandingRefusal = (
  change: BoardStandingChange,
  standing: BoardStanding
): string | null => REFUSALS.get(change)?.get(standing) ?? null;
