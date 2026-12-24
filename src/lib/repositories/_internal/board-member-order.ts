/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMemberWithUserRecord } from '@/lib/types/domain/board-records';

/** What the order reads of a listed member. */
type ListedMember = Pick<BoardMemberWithUserRecord, 'id' | 'removedAt' | 'user'>;

const byId = (a: ListedMember, b: ListedMember): number => a.id.localeCompare(b.id);

/** The most recently removed first. A member who is not removed counts as never. */
const byRemoval = (a: ListedMember, b: ListedMember): number =>
  (b.removedAt?.getTime() ?? -Infinity) - (a.removedAt?.getTime() ?? -Infinity);

/** A to Z, ignoring letter case. One with no username comes before the named. */
const byUsername = (a: ListedMember, b: ListedMember): number =>
  (a.user.username ?? '').localeCompare(b.user.username ?? '', 'en', { sensitivity: 'base' });

const compareListed = (a: ListedMember, b: ListedMember): number => {
  if (a.removedAt !== null || b.removedAt !== null) {
    return byRemoval(a, b) || byId(a, b);
  }

  return byUsername(a, b) || byId(a, b);
};

/**
 * The order of the admin's list of moderators and removed members (ADR-0032):
 * the removed members first, the most recently removed at the top, then the
 * moderators who are not removed, by username. A moderator who is removed is
 * listed with the removed. A tie is broken by id, so every read answers the
 * same order.
 *
 * It reads nothing a member's own writes change. The list was once sorted by
 * the row's `updatedAt`, which a message, a topic and a vote now write
 * (`board-member-claim.ts`), so a moderator moved up each time they wrote.
 * The username is on the user's row, so the order is settled here, after
 * the join, and not in the query. Proved by
 * `board-member-list-order.contract.spec.ts`.
 *
 * @returns A new list; the one given is left as it was.
 */
export const inModeratorListOrder = <M extends ListedMember>(members: readonly M[]): M[] =>
  members.toSorted(compareListed);
