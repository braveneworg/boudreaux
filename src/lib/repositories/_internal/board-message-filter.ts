/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageCursor } from '@/lib/types/domain/board';
import type { BoardMessageReader } from '@/lib/types/domain/board-records';

import { isUnset } from './filter-kit';

/**
 * Message board filters on messages (ADR-0032). `status` always holds a
 * value, so it is matched by value. `hiddenAt` is optional and absent on most
 * messages, so "not hidden" is null or absent. Proved by
 * `board-message-filter.contract.spec.ts`.
 */

/** Hidden while its author is removed from the board: from everyone, its author included. */
const notHidden = isUnset('hiddenAt');

export const boardMessageFilter = {
  /** A message anyone sees: approved, and not hidden. */
  public: { status: 'APPROVED', ...notHidden },
  /** A message awaiting approval: the moderators' queue. */
  held: { status: 'HELD', ...notHidden },
} as const;

/**
 * The messages one reader may see. Everyone sees the public ones. A signed-in
 * reader also sees their own while they are held, and after a moderator
 * removed them. A moderator also sees everyone's held ones.
 *
 * The same rule for a message already read is `canSeeBoardMessage`
 * (`@/lib/board/board-see-message`). The contract spec proves the two agree.
 */
export const boardMessagesVisibleTo = (viewer: BoardMessageReader | null): object => {
  if (viewer === null) {
    return boardMessageFilter.public;
  }

  const own = { authorId: viewer.id, status: { $in: ['HELD', 'REMOVED'] }, ...notHidden };

  return {
    $or: [boardMessageFilter.public, own, ...(viewer.isModerator ? [boardMessageFilter.held] : [])],
  };
};

/**
 * The messages that come before a cursor when the newest is read first: the
 * older ones, and of those written in the same instant, the ones with a
 * smaller id. The id breaks the tie, so a page never repeats or drops one.
 */
export const boardMessagesBefore = ({ at, id }: BoardMessageCursor): object => {
  const createdAt = new Date(at);

  return { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: id } }] };
};

/**
 * The messages that start a thread in a reader's page: under no other
 * message, and either visible to the reader or holding replies anyone can
 * see. The second kind is a message hidden with its author's removal that
 * other members had replied to. The page shows it as a placeholder so their
 * replies keep their place; `canSeeBoardMessage` tells the two apart.
 */
export const boardThreadStartersFor = (viewer: BoardMessageReader | null): object => ({
  ...isUnset('parentId'),
  $or: [boardMessagesVisibleTo(viewer), { replyCount: { $gt: 0 } }],
});
