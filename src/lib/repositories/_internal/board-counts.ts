/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { projectionOf, toPartialRow } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';

import { boardMessageFilter } from './board-message-filter';

import type { ClientSession } from 'mongoose';

/**
 * The counts the board keeps on a row (ADR-0032): a topic's public messages,
 * a message's public replies, and a message's votes each way. Each is written
 * as a fresh count, never as an increment, so running one twice is harmless
 * and a count that was ever wrong is right after the next write.
 *
 * Call them inside a transaction (`runTransaction`). The count and the write
 * then read one snapshot, and two transactions that recount the same row
 * conflict on it: the loser runs again and counts what the winner wrote.
 * Proved by `board-writes.contract.spec.ts`.
 */

/** A message's votes each way. */
export interface BoardVoteCounts {
  upCount: number;
  downCount: number;
}

/** Rewrite a topic's count of the messages anyone can see, replies included and its description not. */
export const recountTopic = async (topicId: string, session: ClientSession): Promise<void> => {
  const replyCount = await dataModel('boardMessage')
    .countDocuments({ topicId, ...boardMessageFilter.listed })
    .session(session);
  await dataModel('boardTopic')
    .updateOne({ _id: topicId }, { $set: { replyCount } })
    .session(session)
    .orFail();
};

/** Write counts onto a message. */
const setOnMessage = async (
  messageId: string,
  counts: BoardVoteCounts | { replyCount: number },
  session: ClientSession
): Promise<void> => {
  await dataModel('boardMessage')
    .updateOne({ _id: messageId }, { $set: counts })
    .session(session)
    .orFail();
};

/** Rewrite a message's count of the replies anyone can see. */
export const recountReplies = async (parentId: string, session: ClientSession): Promise<void> => {
  const replyCount = await dataModel('boardMessage')
    .countDocuments({ parentId, ...boardMessageFilter.public })
    .session(session);
  await setOnMessage(parentId, { replyCount }, session);
};

/** Rewrite a message's votes each way, and answer them. */
export const recountVotes = async (
  messageId: string,
  session: ClientSession
): Promise<BoardVoteCounts> => {
  const votes = dataModel('boardVote');
  // One at a time: a transaction's operations share one session.
  const upCount = await votes.countDocuments({ messageId, value: 1 }).session(session);
  const downCount = await votes.countDocuments({ messageId, value: -1 }).session(session);
  await setOnMessage(messageId, { upCount, downCount }, session);

  return { upCount, downCount };
};

/** Where a message sits: its topic, and the message it replies to, if any. */
export interface BoardMessagePlace {
  topicId: string;
  parentId: string | null;
}

const PLACE_FIELDS = ['topicId', 'parentId'] as const;

/** Where a message sits, read inside the write's transaction. */
export const placeOf = async (id: string, session: ClientSession): Promise<BoardMessagePlace> =>
  toPartialRow(
    'boardMessage',
    await dataModel('boardMessage')
      .findOne({ _id: id }, projectionOf(PLACE_FIELDS))
      .session(session)
      .orFail()
      .lean(),
    PLACE_FIELDS
  );

/** Recount every row a message that became public, or stopped being so, is counted on. */
export const recountAround = async (
  { topicId, parentId }: BoardMessagePlace,
  session: ClientSession
): Promise<void> => {
  await recountTopic(topicId, session);
  if (parentId !== null) {
    await recountReplies(parentId, session);
  }
};
