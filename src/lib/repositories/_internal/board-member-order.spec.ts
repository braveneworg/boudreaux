/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMemberWithUserRecord } from '@/lib/types/domain/board-records';
import { boardMemberRecord } from '@/test-utils/board-record-fixtures';

import { inModeratorListOrder } from './board-member-order';

const JUNE = new Date('2026-06-01T00:00:00.000Z');
const JULY = new Date('2026-07-01T00:00:00.000Z');
const AUGUST = new Date('2026-08-01T00:00:00.000Z');

/** A listed member whose id is its label, so an expectation reads as the order. */
const listed = (
  id: string,
  username: string | null,
  over: Partial<BoardMemberWithUserRecord> = {}
): BoardMemberWithUserRecord => ({ ...boardMemberRecord({ id, ...over }), user: { username } });

const moderator = (id: string, username: string | null): BoardMemberWithUserRecord =>
  listed(id, username, { role: 'MODERATOR' });

const removed = (id: string, removedAt: Date): BoardMemberWithUserRecord =>
  listed(id, `was-${id}`, { removedAt });

const orderOf = (members: BoardMemberWithUserRecord[]): string[] =>
  inModeratorListOrder(members).map(({ id }) => id);

describe('inModeratorListOrder', () => {
  it('puts the removed members first, the most recently removed at the top', () => {
    expect(
      orderOf([
        moderator('mod', 'ann'),
        removed('june', JUNE),
        removed('august', AUGUST),
        removed('july', JULY),
      ])
    ).toEqual(['august', 'july', 'june', 'mod']);
  });

  it('lists the moderators by username, whatever the case', () => {
    expect(orderOf([moderator('z', 'Zed'), moderator('b', 'bea'), moderator('a', 'Amy')])).toEqual([
      'a',
      'b',
      'z',
    ]);
  });

  it('keeps a removed moderator with the removed members, once', () => {
    const both = listed('both', 'ann', { role: 'MODERATOR', removedAt: JULY });

    expect(
      orderOf([moderator('mod', 'aaa'), both, removed('august', AUGUST), removed('june', JUNE)])
    ).toEqual(['august', 'both', 'june', 'mod']);
  });

  it('breaks a tie by id: two removed in one instant, two names alike but for the case', () => {
    expect(
      orderOf([
        moderator('m2', 'ANN'),
        moderator('m1', 'ann'),
        removed('r2', JULY),
        removed('r1', JULY),
      ])
    ).toEqual(['r1', 'r2', 'm1', 'm2']);
  });

  it('lists a moderator with no username before the named ones', () => {
    expect(orderOf([moderator('named', 'ann'), moderator('nameless', null)])).toEqual([
      'nameless',
      'named',
    ]);
  });

  it('answers the same order whatever order it was given, and leaves its input alone', () => {
    const given = [moderator('b', 'bea'), removed('june', JUNE), moderator('a', 'amy')];
    const before = [...given];

    expect([orderOf(given), orderOf(given.toReversed()), given]).toEqual([
      ['june', 'a', 'b'],
      ['june', 'a', 'b'],
      before,
    ]);
  });
});
