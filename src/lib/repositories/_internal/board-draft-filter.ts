/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent, isUnset } from './filter-kit';

/**
 * What a draft attachment is, as stored (ADR-0034): an attachment that no
 * message carries and that is not marked discarded. Both fields are
 * optional, so "no message" and "not marked" are null or absent. This is
 * the one spelling of it: every read and write that means a draft is built
 * from here, so a draft is the same thing to the read the composer shows,
 * to the delete that discards it and to the write that posts it.
 *
 * A row marked discarded is a draft its member removed while it was
 * re-encoding. It is no draft to any of those, and it has one reader of its
 * own: the settle step, which deletes it once its files are all written.
 * Proved by `board-draft-filter.contract.spec.ts`.
 */

const carriedByNoMessage = isUnset('messageId');
const draft = { ...carriedByNoMessage, ...isUnset('discardedAt') };

export const boardDraftFilter = {
  /** The draft with an id. It matches nothing once a message carries the attachment. */
  withId: (id: string): object => ({ _id: id, ...draft }),

  /** What an author uploaded and has not posted: a member holds one at a time. */
  heldBy: (authorId: string): object => ({ authorId, ...draft }),

  /** The row with an id that was marked discarded, and that no message carries. */
  discardedWithId: (id: string): object => ({
    _id: id,
    ...carriedByNoMessage,
    ...isPresent('discardedAt'),
  }),
};
