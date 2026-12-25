/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardViewer } from '@/lib/types/domain/board';
import type { BoardMemberRecord } from '@/lib/types/domain/board-records';
import { BOARD_MEMBER_VIEWER, boardMemberRecord } from '@/test-utils/board-record-fixtures';

import {
  boardAttachesOf,
  boardStandingOf,
  boardStandingRefusal,
  boardViewerOf,
  holdsLeaveToAttach,
  holdsModeratorRole,
  isBoardAdmin,
  isRemovedFromBoard,
} from './board-standing';

const AT = new Date('2026-12-10T00:00:00.000Z');
const USER_ID = 'a'.repeat(24);

const ALLOWED = { attachAllowedAt: AT, attachAllowedBy: 'u9' };
const EXEMPT = { ...ALLOWED, attachExemptAt: AT, attachExemptBy: 'u8' };
const MODERATOR = { role: 'MODERATOR' as const };
const REMOVED = { removedAt: AT, removedBy: 'u7' };

const row = (over: Partial<BoardMemberRecord> = {}): BoardMemberRecord => boardMemberRecord(over);

describe('boardStandingOf', () => {
  // Each row holds everything the standings after it hold too, so the answer
  // is the one that outranks the rest and nothing below it.
  it.each([
    ['removed', 'admin', row({ ...REMOVED, ...MODERATOR, ...EXEMPT })],
    ['admin', 'admin', row({ ...MODERATOR, ...EXEMPT })],
    ['moderator', 'user', row({ ...MODERATOR, ...EXEMPT })],
    ['exempt', 'user', row(EXEMPT)],
    ['attaching', 'user', row(ALLOWED)],
    ['plain', 'user', row()],
  ] as const)(
    'answers %s for one who is that and everything it outranks',
    (standing, role, member) => {
      expect(boardStandingOf({ role }, member)).toBe(standing);
    }
  );

  it.each([
    ['who holds the moderator role', row({ ...REMOVED, ...MODERATOR })],
    ['who can attach', row({ ...REMOVED, ...ALLOWED })],
    ['who is exempt from approval', row({ ...REMOVED, ...EXEMPT })],
    ['with nothing else on their row', row(REMOVED)],
  ])('answers removed, and nothing else, for a removed member %s', (_what, member) => {
    expect(boardStandingOf({ role: 'user' }, member)).toBe('removed');
  });

  it.each([
    ['a user with no member row', 'user', null],
    ['a manager, whose site role moderates nothing here', 'manager', null],
    ['a user with no site role', null, null],
    ['a member let back, whose row keeps the removal as null', 'user', row({ removedAt: null })],
    ['a member with an exemption and no leave to attach', 'user', row({ attachExemptAt: AT })],
  ])('answers plain for %s', (_who, role, member) => {
    expect(boardStandingOf({ role }, member)).toBe('plain');
  });

  it('answers admin for an admin with no member row', () => {
    expect(boardStandingOf({ role: 'admin' }, null)).toBe('admin');
  });
});

describe('what a member’s row holds, whatever outranks it', () => {
  it.each([
    ['a removal', isRemovedFromBoard, row(REMOVED)],
    ['the moderator role', holdsModeratorRole, row({ ...REMOVED, ...MODERATOR })],
    ['a leave to attach', holdsLeaveToAttach, row({ ...REMOVED, ...ALLOWED })],
  ])('finds %s on a row that holds it', (_what, holds, member) => {
    expect(holds(member)).toBe(true);
  });

  it.each([
    ['a removal', isRemovedFromBoard],
    ['the moderator role', holdsModeratorRole],
    ['a leave to attach', holdsLeaveToAttach],
  ])('finds %s neither on a row that says nothing nor where there is no row', (_what, holds) => {
    expect([holds(row()), holds(null)]).toEqual([false, false]);
  });
});

describe('boardAttachesOf', () => {
  it.each([
    ['removed', 'never'],
    ['admin', 'freely'],
    ['moderator', 'freely'],
    ['exempt', 'freely'],
    ['attaching', 'held'],
    ['plain', 'never'],
  ] as const)('says one who is %s attaches %s', (standing, attaches) => {
    expect(boardAttachesOf(standing)).toBe(attaches);
  });
});

describe('boardViewerOf', () => {
  const user = { id: USER_ID, username: 'ann', role: 'user' };
  const viewer = (over: Partial<BoardViewer> = {}): BoardViewer => ({
    ...BOARD_MEMBER_VIEWER,
    id: USER_ID,
    ...over,
  });

  it.each([
    ['a plain member', 'user', null, viewer()],
    [
      'a board moderator',
      'user',
      row(MODERATOR),
      viewer({ isModerator: true, attaches: 'freely' }),
    ],
    ['an admin', 'admin', null, viewer({ isAdmin: true, isModerator: true, attaches: 'freely' })],
    ['a member who can attach', 'user', row(ALLOWED), viewer({ attaches: 'held' })],
    ['a member exempt from approval', 'user', row(EXEMPT), viewer({ attaches: 'freely' })],
    [
      'a removed member, whatever their row still holds',
      'user',
      row({ ...REMOVED, ...MODERATOR, ...EXEMPT }),
      viewer({ isRemoved: true }),
    ],
  ])('reads %s', (_who, role, member, expected) => {
    expect(boardViewerOf({ ...user, role }, member)).toEqual(expected);
  });

  // The admin pages are the site's, gated by the site role: the board still
  // links a removed admin to them, and lets them do nothing of its own.
  it('keeps a removed admin’s site role, and nothing the board gives an admin', () => {
    expect(boardViewerOf({ ...user, role: 'admin' }, row(REMOVED))).toEqual(
      viewer({ isAdmin: true, isRemoved: true })
    );
  });

  it('reads a user who has not chosen a username as nameless', () => {
    expect(boardViewerOf({ id: USER_ID, role: null }, null)).toEqual(viewer({ username: null }));
  });
});

describe('isBoardAdmin', () => {
  it('finds an admin who moderates the board', () => {
    expect(isBoardAdmin({ ...BOARD_MEMBER_VIEWER, isAdmin: true, isModerator: true })).toBe(true);
  });

  it.each([
    ['a board moderator who is no admin', { isModerator: true }],
    ['an admin who was removed from the board', { isAdmin: true, isRemoved: true }],
    ['a plain member', {}],
  ])('does not find %s', (_who, over) => {
    expect(isBoardAdmin({ ...BOARD_MEMBER_VIEWER, ...over })).toBe(false);
  });
});

describe('boardStandingRefusal', () => {
  const REMOVED_ATTACH =
    'That user was removed from the board. An admin has to let them back first.';
  const MODERATOR_REMOVE =
    'A moderator can’t be removed from the board. An admin has to take the role away first.';

  it.each([
    ['allow-attaching', 'removed', REMOVED_ATTACH],
    ['allow-attaching', 'admin', 'That user is an admin, who can already attach.'],
    ['allow-attaching', 'moderator', 'That user is a moderator, who can already attach.'],
    ['allow-attaching', 'exempt', 'That user can already attach.'],
    ['allow-attaching', 'attaching', 'That user can already attach.'],
    ['allow-attaching', 'plain', null],
    ['grant-moderator', 'removed', 'That user was removed from the board. Let them back first.'],
    ['grant-moderator', 'admin', 'That user is an admin, who can already moderate the board.'],
    ['grant-moderator', 'moderator', 'That user is already a moderator.'],
    ['grant-moderator', 'exempt', null],
    ['grant-moderator', 'attaching', null],
    ['grant-moderator', 'plain', null],
    // Removing a removed member again is refused nothing: it changes nothing.
    ['remove-member', 'removed', null],
    ['remove-member', 'admin', 'An admin can’t be removed from the board.'],
    ['remove-member', 'moderator', MODERATOR_REMOVE],
    ['remove-member', 'exempt', null],
    ['remove-member', 'attaching', null],
    ['remove-member', 'plain', null],
  ] as const)('answers %s of one who is %s with %j', (change, standing, refusal) => {
    expect(boardStandingRefusal(change, standing)).toBe(refusal);
  });
});
