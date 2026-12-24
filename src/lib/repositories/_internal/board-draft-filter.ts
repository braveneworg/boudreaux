/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isUnset } from './filter-kit';

/**
 * What a draft attachment is, as stored (ADR-0034): an attachment that no
 * message carries. `messageId` is optional, so "no message" is null or
 * absent. This is the one spelling of it: every read and write that means a
 * draft is built from here, so a draft is the same thing to the read the
 * composer shows, to the delete that discards it and to the write that
 * posts it. Proved by `board-draft-filter.contract.spec.ts`.
 */

const carriedByNoMessage = isUnset('messageId');

export const boardDraftFilter = {
  /** The draft with an id. It matches nothing once a message carries the attachment. */
  withId: (id: string): object => ({ _id: id, ...carriedByNoMessage }),

  /** What an author uploaded and has not posted: a member holds one at a time. */
  heldBy: (authorId: string): object => ({ authorId, ...carriedByNoMessage }),
};
