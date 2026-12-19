/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { prisma } from '@/lib/prisma';
import type { BoardMessageCursor } from '@/lib/types/domain/board';
import type {
  BoardMessageInTopicRecord,
  BoardMessageMatch,
  BoardMessageReader,
  BoardMessageWithAuthorRecord,
  BoardTopicActivity,
  CreateBoardMessageData,
} from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';

import { BOARD_WRITE_ATTEMPTS, recountAround } from './_internal/board-counts';
import {
  boardAuthorInclude,
  boardInTopicInclude,
  boardNewestFirst,
  boardOldestFirst,
} from './_internal/board-shapes';
import {
  boardMessageWhere,
  boardMessagesBefore,
  boardMessagesVisibleTo,
  boardThreadStartersFor,
} from './_internal/board-where';
import { runQuery } from './_internal/map-prisma-error';
import { containsText, isUnset } from './_internal/where-kit';
import { retryOnWriteConflict } from './_internal/write-conflict';

import type { Prisma } from '@prisma/client';

export { canSeeBoardMessage } from './_internal/board-where';

const DRAFT_GONE_MESSAGE = 'That attachment is no longer waiting.';

/**
 * Make an author's draft the attachment of a message just stored, inside the
 * transaction that stored it. The write matches only a draft, so the caller
 * need not have read it, and throwing here stores neither.
 */
const postDraftWith = async (
  tx: Pick<typeof prisma, 'boardAttachment'>,
  attachmentId: string,
  { id: messageId, authorId }: { id: string; authorId: string }
): Promise<void> => {
  const { count } = await tx.boardAttachment.updateMany({
    where: { id: attachmentId, authorId, AND: [isUnset('messageId')] },
    data: { messageId },
  });
  if (count !== 1) {
    throw new DataError('NOT_FOUND', DRAFT_GONE_MESSAGE);
  }
};

/**
 * Data-access layer for the messages a reader loads and a member writes
 * (ADR-0032). Every read takes the reader and applies
 * `boardMessagesVisibleTo`, so no caller can forget who may see what. A
 * moderator's decisions live in `BoardModerationRepository`.
 */
export class BoardMessageRepository {
  /**
   * Store a message. One that is public at once is counted on its topic, and
   * on the message it replies to, in the same transaction; writers racing on
   * one topic run again in turn.
   *
   * @param attachmentId - The author's draft to post with it. The same
   *   transaction makes the draft the message's, so neither is stored
   *   without the other, and a draft posted twice at once is posted once.
   * @throws DataError `NOT_FOUND` when the draft is no longer one: already
   *   posted, removed, or not the author's.
   */
  static async create(
    data: CreateBoardMessageData,
    attachmentId: string | null = null
  ): Promise<BoardMessageWithAuthorRecord> {
    return retryOnWriteConflict(
      () =>
        runQuery(() =>
          prisma.$transaction(async (tx) => {
            const message = await tx.boardMessage.create({ data, include: boardAuthorInclude });
            if (attachmentId !== null) {
              await postDraftWith(tx, attachmentId, message);
            }

            if (message.status === 'APPROVED') {
              await recountAround(tx, message);
            }

            return message;
          })
        ),
      BOARD_WRITE_ATTEMPTS
    );
  }

  /** Find a message in any state, with its author. Returns `null` when not found. */
  static async findById(id: string): Promise<BoardMessageWithAuthorRecord | null> {
    return prisma.boardMessage.findUnique({ where: { id }, include: boardAuthorInclude });
  }

  /**
   * A page of the messages that start a thread in a topic, newest first:
   * the newest `take`, or the `take` before a cursor. It includes a message
   * the reader may not see when it holds public replies; the caller shows
   * that one as a placeholder (`canSeeBoardMessage`).
   */
  static async findPage(
    topicId: string,
    viewer: BoardMessageReader | null,
    take: number,
    before?: BoardMessageCursor
  ): Promise<BoardMessageWithAuthorRecord[]> {
    return prisma.boardMessage.findMany({
      where: {
        topicId,
        AND: [boardThreadStartersFor(viewer), ...(before ? [boardMessagesBefore(before)] : [])],
      },
      include: boardAuthorInclude,
      orderBy: boardNewestFirst,
      take,
    });
  }

  /** The replies under one message, oldest first. */
  static async findReplies(
    parentId: string,
    viewer: BoardMessageReader | null,
    take: number
  ): Promise<BoardMessageWithAuthorRecord[]> {
    return prisma.boardMessage.findMany({
      where: { parentId, AND: [boardMessagesVisibleTo(viewer)] },
      include: boardAuthorInclude,
      orderBy: boardOldestFirst,
      take,
    });
  }

  /** How many messages a member wrote since a moment, in any state: the posting limit. */
  static async countByAuthorSince(authorId: string, since: Date): Promise<number> {
    return prisma.boardMessage.count({ where: { authorId, createdAt: { gte: since } } });
  }

  /** The public messages that match, newest first, each with its topic's title. */
  static async search(
    match: BoardMessageMatch,
    take: number
  ): Promise<BoardMessageInTopicRecord[]> {
    const matching: Prisma.BoardMessageWhereInput =
      'text' in match ? { bodyText: containsText(match.text) } : { authorId: match.authorId };

    return prisma.boardMessage.findMany({
      where: { ...matching, AND: [boardMessageWhere.public] },
      include: boardInTopicInclude,
      orderBy: boardNewestFirst,
      take,
    });
  }

  /** How many public messages were written in each topic since a moment. */
  static async countPublicByTopicSince(since: Date): Promise<BoardTopicActivity[]> {
    const groups = await prisma.boardMessage.groupBy({
      by: ['topicId'],
      where: { createdAt: { gte: since }, AND: [boardMessageWhere.public] },
      _count: { _all: true },
    });

    return groups.map(({ topicId, _count }) => ({ topicId, count: _count._all }));
  }

  /**
   * Everyone who wrote a public message in a topic, the earliest to post
   * first. The id breaks a tie, so the order never changes between reads.
   */
  static async findParticipantIds(topicId: string): Promise<string[]> {
    const groups = await prisma.boardMessage.groupBy({
      by: ['authorId'],
      where: { topicId, AND: [boardMessageWhere.public] },
      _min: { createdAt: true },
      orderBy: [{ _min: { createdAt: 'asc' } }, { authorId: 'asc' }],
    });

    return groups.map(({ authorId }) => authorId);
  }
}
