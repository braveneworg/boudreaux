/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { prisma } from '@/lib/prisma';

import { boardMessageWhere } from './board-where';

/**
 * The counts the board keeps on a row (ADR-0031): a topic's public messages,
 * a message's public replies, and a message's votes each way. Each is written
 * as a fresh count, never as an increment, so running one twice is harmless
 * and a count that was ever wrong is right after the next write.
 *
 * Call them inside a transaction. The count and the write then read one
 * snapshot, and two transactions that recount the same row conflict on it: the
 * loser runs again and counts what the winner wrote
 * (`retryOnWriteConflict`). Proved by `board-counts.contract.spec.ts`.
 */

/**
 * The models a recount reads and writes. Both the client and the client a
 * transaction hands its callback satisfy it.
 */
export type BoardCountClient = Pick<typeof prisma, 'boardTopic' | 'boardMessage' | 'boardVote'>;

/** A message's votes each way. */
export interface BoardVoteCounts {
  upCount: number;
  downCount: number;
}

/**
 * How many writers may race to recount one row before the last is refused
 * with the conflict: several members posting in one topic at once.
 */
export const BOARD_WRITE_ATTEMPTS = 6;

/** Rewrite a topic's count of the messages anyone can see, replies included. */
export const recountTopic = async (tx: BoardCountClient, topicId: string): Promise<void> => {
  const replyCount = await tx.boardMessage.count({
    where: { topicId, AND: [boardMessageWhere.public] },
  });
  await tx.boardTopic.update({ where: { id: topicId }, data: { replyCount } });
};

/** Rewrite a message's count of the replies anyone can see. */
export const recountReplies = async (tx: BoardCountClient, parentId: string): Promise<void> => {
  const replyCount = await tx.boardMessage.count({
    where: { parentId, AND: [boardMessageWhere.public] },
  });
  await tx.boardMessage.update({ where: { id: parentId }, data: { replyCount } });
};

/** Rewrite a message's votes each way, and answer them. */
export const recountVotes = async (
  tx: BoardCountClient,
  messageId: string
): Promise<BoardVoteCounts> => {
  const upCount = await tx.boardVote.count({ where: { messageId, value: 1 } });
  const downCount = await tx.boardVote.count({ where: { messageId, value: -1 } });
  await tx.boardMessage.update({ where: { id: messageId }, data: { upCount, downCount } });

  return { upCount, downCount };
};

/** Where a message sits: its topic, and the message it replies to, if any. */
export interface BoardMessagePlace {
  topicId: string;
  parentId: string | null;
}

/** Recount every row a message that became public, or stopped being so, is counted on. */
export const recountAround = async (
  tx: BoardCountClient,
  { topicId, parentId }: BoardMessagePlace
): Promise<void> => {
  await recountTopic(tx, topicId);
  if (parentId !== null) {
    await recountReplies(tx, parentId);
  }
};
