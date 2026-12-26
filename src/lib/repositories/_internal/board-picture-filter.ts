/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isUnset } from './filter-kit';

/**
 * What a waiting picture is, as stored (ADR-0039): one its author uploaded
 * and has not posted, so no message holds it. This is the one spelling of
 * it: the read before a post, the write that posts it and the delete that
 * clears it are all built from here.
 */
const waiting = isUnset('messageId');

export const boardPictureFilter = {
  /** The waiting picture with an id. It matches nothing once a message holds it. */
  waitingWithId: (id: string): object => ({ _id: id, ...waiting }),

  /** Every picture an author uploaded and has not posted. */
  waitingOf: (authorId: string): object => ({ authorId, ...waiting }),
};
