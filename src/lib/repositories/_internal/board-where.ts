/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boardCategoriesMatching, normalizeBoardTag } from '@/lib/constants/board';
import type { BoardMessageCursor } from '@/lib/types/domain/board';
import type { BoardMessageReader } from '@/lib/types/domain/board-records';

import { containsText, isUnset } from './where-kit';

import type { Prisma } from '@prisma/client';

/**
 * Message board `where` fragments (ADR-0031). `status` is non-null with a
 * default, so it is matched by value. `hiddenAt` and `creatorRemovedAt` are
 * optional and absent on most rows, so "not set" is null or absent.
 * Proved by `board-where.contract.spec.ts` (messages) and
 * `board-topic-where.contract.spec.ts` (topics).
 */

/** The fields {@link canSeeBoardMessage} reads from a loaded message. */
export interface BoardMessageStanding {
  authorId: string;
  status: string;
  hiddenAt: Date | null;
}

/** Hidden while its author is removed from the board: from everyone, its author included. */
const notHidden = isUnset('hiddenAt');

export const boardMessageWhere = {
  /** A message anyone sees: approved, and not hidden. */
  public: { status: 'APPROVED', AND: [notHidden] },
  /** A message awaiting approval: the moderators' queue. */
  held: { status: 'HELD', AND: [notHidden] },
} as const satisfies Record<string, Prisma.BoardMessageWhereInput>;

/**
 * The messages one reader may see. Everyone sees the public ones. A signed-in
 * reader also sees their own while they are held, and after a moderator
 * removed them. A moderator also sees everyone's held ones.
 */
export const boardMessagesVisibleTo = (
  viewer: BoardMessageReader | null
): Prisma.BoardMessageWhereInput => {
  if (viewer === null) {
    return boardMessageWhere.public;
  }

  const own: Prisma.BoardMessageWhereInput = {
    authorId: viewer.id,
    status: { in: ['HELD', 'REMOVED'] },
    AND: [notHidden],
  };

  return {
    OR: [boardMessageWhere.public, own, ...(viewer.isModerator ? [boardMessageWhere.held] : [])],
  };
};

/**
 * Whether a reader may see a loaded message: the predicate form of
 * {@link boardMessagesVisibleTo}. The contract spec proves the two agree.
 */
export const canSeeBoardMessage = (
  { authorId, status, hiddenAt }: BoardMessageStanding,
  viewer: BoardMessageReader | null
): boolean => {
  if (hiddenAt !== null) {
    return false;
  }

  if (status === 'APPROVED') {
    return true;
  }

  if (viewer === null) {
    return false;
  }

  return viewer.id === authorId || (status === 'HELD' && viewer.isModerator);
};

export const boardTopicWhere = {
  /**
   * A topic the list shows: its creator is on the board, or other members
   * have posted in it. A removed member's own messages are hidden and so
   * uncounted, which leaves a topic only they posted in at zero.
   */
  listed: { OR: [...isUnset('creatorRemovedAt').OR, { replyCount: { gt: 0 } }] },
} as const satisfies Record<string, Prisma.BoardTopicWhereInput>;

/** The `@` or `#` someone may start a username or a tag with. */
const LEADING_SIGIL = /^[@#]+/;

/**
 * A topic the list's search finds for `term`: its title or its creator's
 * username contains it, a tag is exactly it, or its category's label
 * contains it, whatever the case. A term with no text filters nothing.
 *
 * A creator removed from the board is not named on the topic that stays
 * listed, so their username does not find it: a search that did would name
 * them all the same.
 *
 * It filters the `creator` relation inside an `OR`, as the submissions
 * search does; `board-topic-where.contract.spec.ts` proves it.
 */
export const boardTopicMatching = (term: string): Prisma.BoardTopicWhereInput => {
  const text = term.trim().replace(LEADING_SIGIL, '').trim();
  if (text === '') {
    return {};
  }

  const contains = containsText(text);
  const tag = normalizeBoardTag(text);
  const categories = boardCategoriesMatching(text);

  return {
    OR: [
      { title: contains },
      { creator: { is: { username: contains } }, AND: [isUnset('creatorRemovedAt')] },
      ...(tag === '' ? [] : [{ tags: { has: tag } }]),
      ...(categories.length === 0 ? [] : [{ category: { in: categories } }]),
    ],
  };
};

/**
 * The messages that come before a cursor when the newest is read first: the
 * older ones, and of those written in the same instant, the ones with a
 * smaller id. The id breaks the tie, so a page never repeats or drops one.
 */
export const boardMessagesBefore = ({
  at,
  id,
}: BoardMessageCursor): Prisma.BoardMessageWhereInput => {
  const createdAt = new Date(at);

  return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
};

/**
 * The messages that start a thread in a reader's page: under no other
 * message, and either visible to the reader or holding replies anyone can
 * see. The second kind is a message hidden with its author's removal that
 * other members had replied to. The page shows it as a placeholder so their
 * replies keep their place; `canSeeBoardMessage` tells the two apart.
 */
export const boardThreadStartersFor = (
  viewer: BoardMessageReader | null
): Prisma.BoardMessageWhereInput => ({
  AND: [isUnset('parentId'), { OR: [boardMessagesVisibleTo(viewer), { replyCount: { gt: 0 } }] }],
});
