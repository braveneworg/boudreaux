/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardMessageCursor } from '@/lib/types/domain/board';
import type { BoardMessageReader } from '@/lib/types/domain/board-records';

import { isPresent, isUnset } from './filter-kit';

/**
 * Message board filters on messages (ADR-0032). `status` always holds a
 * value, so it is matched by value. `hiddenAt` and the three archive stamps are
 * optional and absent on most messages, so "not hidden" and "not archived" are
 * null or absent. Proved by
 * `board-message-filter.contract.spec.ts`.
 */

/**
 * Not hidden from everyone, its author included, as a message is while its
 * author is removed from the board, or its thread or topic is archived.
 */
const inPlace = {
  ...isUnset('hiddenAt'),
  ...isUnset('threadArchivedAt'),
  ...isUnset('topicArchivedAt'),
};

/** Nor archived by itself, which leaves it to its author alone. */
const notHidden = { ...inPlace, ...isUnset('archivedAt') };

/** Archived neither by itself nor with its thread or topic. */
const notArchived = {
  ...isUnset('archivedAt'),
  ...isUnset('threadArchivedAt'),
  ...isUnset('topicArchivedAt'),
};

/**
 * Not its topic's description, which is shown under its title in place of the list
 * (ADR-0039), and is archived and deleted with its topic, never by itself. Absent on every message
 * older than the field.
 */
export const notDescription = { isDescription: { $ne: true } };

export const boardMessageFilter = {
  /** A message anyone sees: approved, and not hidden. */
  public: { status: 'APPROVED', ...notHidden },
  /** A public message of the topic's own list: what a topic counts and a search finds. */
  listed: { status: 'APPROVED', ...notHidden, ...notDescription },
  /**
   * A message anyone sees while its author is on the board: approved, and not
   * archived. Whether the author is removed is not looked at.
   */
  publicWithAuthor: { status: 'APPROVED', ...notArchived },
  /** A message awaiting approval: the moderators' queue. */
  held: { status: 'HELD', ...notHidden },
  /** A message a moderator archived by itself: a thread, or one reply. */
  archived: isPresent('archivedAt'),
} as const;

/**
 * The messages one reader may see. Everyone sees the public ones. A signed-in
 * reader also sees their own while they are held, and after a moderator
 * removed or archived them. A moderator also sees everyone's held ones.
 *
 * The same rule for a message already read is `canSeeBoardMessage`
 * (`@/lib/board/board-see-message`). The contract spec proves the two agree.
 */
export const boardMessagesVisibleTo = (viewer: BoardMessageReader | null): object => {
  if (viewer === null) {
    return boardMessageFilter.public;
  }

  const own = {
    authorId: viewer.id,
    ...inPlace,
    $or: [{ status: { $in: ['HELD', 'REMOVED'] } }, boardMessageFilter.archived],
  };

  return {
    $or: [boardMessageFilter.public, own, ...(viewer.isModerator ? [boardMessageFilter.held] : [])],
  };
};

/** What a topic's creator wrote about it, as a reader may see it: one message at most. */
export const boardDescriptionFor = (
  topicId: string,
  viewer: BoardMessageReader | null
): object => ({
  topicId,
  ...isUnset('parentId'),
  isDescription: true,
  ...boardMessagesVisibleTo(viewer),
});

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
 * message, not the topic's description, and either visible to the reader or
 * holding replies anyone can see. The second kind is a message hidden with
 * its author's removal that other members had replied to, and never one a
 * moderator archived: that leaves nothing in its place (ADR-0040). The page shows it as a placeholder so their
 * replies keep their place; `canSeeBoardMessage` tells the two apart.
 */
export const boardThreadStartersFor = (viewer: BoardMessageReader | null): object => ({
  ...isUnset('parentId'),
  ...notDescription,
  $or: [boardMessagesVisibleTo(viewer), { ...notArchived, replyCount: { $gt: 0 } }],
});
