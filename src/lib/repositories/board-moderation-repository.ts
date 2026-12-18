/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import type {
  BoardMessageDecision,
  BoardMessageInTopicRecord,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';

import {
  BOARD_WRITE_ATTEMPTS,
  recountAround,
  recountReplies,
  recountTopic,
} from './_internal/board-counts';
import {
  boardAuthorInclude,
  boardInTopicInclude,
  boardOldestFirst,
} from './_internal/board-shapes';
import { boardMessageWhere } from './_internal/board-where';
import { runQuery } from './_internal/map-prisma-error';
import { isPresent, isUnset } from './_internal/where-kit';
import { retryOnWriteConflict } from './_internal/write-conflict';

import type { BoardCountClient } from './_internal/board-counts';

/**
 * The models a moderator's write touches. Both the client and the client a
 * transaction hands its callback satisfy it.
 */
type ModerationClient = BoardCountClient & Pick<typeof prisma, 'boardMember'>;

/** Run a transaction, again in turn when it loses a write conflict. */
const serialised = <T>(work: (tx: ModerationClient) => Promise<T>): Promise<T> =>
  retryOnWriteConflict(
    () => runQuery(() => prisma.$transaction((tx) => work(tx))),
    BOARD_WRITE_ATTEMPTS
  );

/**
 * Rewrite every count a member's messages are part of: each topic and each
 * thread they wrote in. One short transaction per row, in turn, so a member
 * with a long history never holds one long transaction open, and running it
 * again after a failure only counts again.
 */
const recountForAuthor = async (authorId: string): Promise<void> => {
  const places = await prisma.boardMessage.findMany({
    where: { authorId },
    select: { topicId: true, parentId: true },
  });
  const topicIds = new Set(places.map(({ topicId }) => topicId));
  const parentIds = new Set(
    places.flatMap(({ parentId }) => (parentId === null ? [] : [parentId]))
  );

  for (const topicId of topicIds) {
    await serialised((tx) => recountTopic(tx, topicId));
  }
  for (const parentId of parentIds) {
    await serialised((tx) => recountReplies(tx, parentId));
  }
};

/**
 * Data-access layer for what a moderator does on the board (ADR-0032): the
 * queue of held messages, the decision on each, and removing a member from
 * the board or letting them back.
 */
export class BoardModerationRepository {
  /** The messages awaiting approval, the longest wait first, each with its topic's title. */
  static async findHeld(take: number): Promise<BoardMessageInTopicRecord[]> {
    return prisma.boardMessage.findMany({
      where: boardMessageWhere.held,
      include: boardInTopicInclude,
      orderBy: boardOldestFirst,
      take,
    });
  }

  /** How many messages await approval. */
  static async countHeld(): Promise<number> {
    return prisma.boardMessage.count({ where: boardMessageWhere.held });
  }

  /**
   * Write a moderator's decision onto a message that is still held, and
   * count it where it is now public. Returns `null` when the message is not
   * held any more: another moderator decided first, or it does not exist.
   */
  static async decide(
    id: string,
    decision: BoardMessageDecision
  ): Promise<BoardMessageWithAuthorRecord | null> {
    return serialised(async (tx) => {
      const { count } = await tx.boardMessage.updateMany({
        where: { id, status: 'HELD' },
        data: decision,
      });
      if (count === 0) {
        return null;
      }

      const message = await tx.boardMessage.findUnique({
        where: { id },
        include: boardAuthorInclude,
      });
      if (message?.status === 'APPROVED') {
        await recountAround(tx, message);
      }

      return message;
    });
  }

  /**
   * Remove a member from the board: one transaction stamps their member row,
   * hides every message of theirs not yet hidden, and marks the topics they
   * started. The counts are rewritten after it. Safe to run twice.
   */
  static async removeMember(userId: string, removedBy: string, at: Date): Promise<void> {
    await serialised(async (tx) => {
      await tx.boardMember.upsert({
        where: { userId },
        create: { userId, removedAt: at, removedBy },
        update: { removedAt: at, removedBy },
      });
      await tx.boardMessage.updateMany({
        where: { authorId: userId, AND: [isUnset('hiddenAt')] },
        data: { hiddenAt: at },
      });
      await tx.boardTopic.updateMany({
        where: { creatorId: userId },
        data: { creatorRemovedAt: at },
      });
    });
    await recountForAuthor(userId);
  }

  /**
   * Let a removed member back: the reverse of {@link removeMember}. A hidden
   * stamp is only ever written by a removal, so clearing every one of theirs
   * shows exactly what the removal hid.
   */
  static async restoreMember(userId: string): Promise<void> {
    await serialised(async (tx) => {
      await tx.boardMember.updateMany({
        where: { userId },
        data: { removedAt: null, removedBy: null },
      });
      await tx.boardMessage.updateMany({
        where: { authorId: userId, ...isPresent('hiddenAt') },
        data: { hiddenAt: null },
      });
      await tx.boardTopic.updateMany({
        where: { creatorId: userId },
        data: { creatorRemovedAt: null },
      });
    });
    await recountForAuthor(userId);
  }
}
