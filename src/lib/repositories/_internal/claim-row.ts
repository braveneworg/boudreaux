/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';

import type { ClientSession } from 'mongoose';

/** The rows a transaction writes first, so that two transactions on one of them conflict. */
type ClaimedModel = 'boardMember' | 'boardMessage' | 'boardTopic' | 'tour' | 'tourDate';

/**
 * Write the row's `updatedAt` inside a transaction, as the first thing it
 * does: a second transaction that claims the same row then loses a write
 * conflict, and `runTransaction` runs it again after the first. The stamp is
 * `now`, or one millisecond past the stored one when that is not earlier:
 * MongoDB skips an update that changes nothing, and a skipped write
 * conflicts with nobody. Proved by the race cases of `tour-images`,
 * `board-attachment` and `board-writes`.
 *
 * Answers the update's query, so a caller can add `orFail()`.
 */
export const claimRow = (
  model: ClaimedModel,
  filter: Record<string, string>,
  now: Date,
  session: ClientSession
): ReturnType<ReturnType<typeof dataModel<ClaimedModel>>['updateOne']> =>
  dataModel(model)
    .updateOne(
      filter,
      [{ $set: { updatedAt: { $max: [now, { $add: ['$updatedAt', 1] }] } } }],
      // Mongoose would stamp `updatedAt` itself, with `now` alone.
      { timestamps: false, updatePipeline: true }
    )
    .session(session);
