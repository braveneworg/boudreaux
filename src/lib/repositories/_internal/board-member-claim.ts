/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_MEMBER_REMOVED_MESSAGE } from '@/lib/constants/board';
import { dataModel } from '@/lib/mongoose';
import { DataError } from '@/lib/types/domain/errors';

import { claimRow } from './claim-row';
import { isPresent } from './filter-kit';

import type { ClientSession } from 'mongoose';

/**
 * Write a user's member row as the first thing a transaction does, making
 * the row when they have none, so that two transactions about one member
 * conflict and run in turn (`claimRow`). On MongoDB two transactions that
 * only insert never conflict; two that both make the row collide on its
 * unique index instead.
 *
 * @param now - The moment written to the member row.
 */
export const claimMemberRow = async (
  userId: string,
  now: Date,
  session: ClientSession
): Promise<void> => {
  const { matchedCount } = await claimRow('boardMember', { userId }, now, session);
  if (matchedCount === 0) {
    // A new row is a real write. Mongoose writes its own `updatedAt` over
    // a given one unless told not to.
    await dataModel('boardMember')
      .updateOne(
        { userId },
        { $set: { updatedAt: now } },
        { upsert: true, timestamps: { updatedAt: false } }
      )
      .session(session);
  }
};

/**
 * Claim the member row of someone about to write to the board (a message, a
 * topic, a vote) and refuse them when it says they were removed. The
 * services check the member too, but as they were read before the
 * transaction: a removal that lands in between writes no row this write
 * touches, so without the claim both would commit, and the write would stay
 * on the board of a member who is off it. With it the two conflict. The
 * write that runs second reads the row afresh here and stores nothing; the
 * removal that runs second hides what the write stored, with the rest.
 * Proved by `services/board-removed-member-writes.contract.spec.ts`.
 *
 * @throws DataError `INVALID_INPUT`, with no cause and in the words the
 *   services refuse a removed member with: it is shown to them as written.
 */
export const claimWritingMember = async (userId: string, session: ClientSession): Promise<void> => {
  await claimMemberRow(userId, new Date(), session);
  const removed = await dataModel('boardMember')
    .countDocuments({ userId, ...isPresent('removedAt') })
    .session(session);
  if (removed > 0) {
    throw new DataError('INVALID_INPUT', BOARD_MEMBER_REMOVED_MESSAGE);
  }
};
