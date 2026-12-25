/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import type { BoardOwnVote } from '@/lib/constants/board';
import { dataModel } from '@/lib/mongoose';
import type { BoardVoteOutcome } from '@/lib/types/domain/board';
import type {
  BoardTopicActivity,
  BoardVoteRecord,
  CastBoardVoteData,
} from '@/lib/types/domain/board-records';

import { countByTopic } from './_internal/board-activity';
import { recountVotes } from './_internal/board-counts';
import { claimWritingMember } from './_internal/board-member-claim';
import { claimRow } from './_internal/claim-row';
import { repository } from './_internal/repository';
import { projectionOf, toPartialRow, type Row } from './_internal/stored-rows';
import { runTransaction } from './_internal/transaction';

import type { AssertExact } from './_internal/drift';
import type { ClientSession } from 'mongoose';

const VOTE_FIELDS = ['messageId', 'value'] as const;

// Fail `pnpm run typecheck` if the hand-written record drifts from the stored row.
type _VoteDrift = AssertExact<
  BoardVoteRecord,
  Pick<Row<'boardVote'>, (typeof VOTE_FIELDS)[number]>
>;
const _voteDrift: _VoteDrift = true;

/**
 * Write one vote, and answer the vote its caster then holds: the value cast,
 * or 0 when it took back the same vote. A switched vote counts as cast now.
 */
const writeVote = async (
  vote: CastBoardVoteData,
  session: ClientSession
): Promise<BoardOwnVote> => {
  const { messageId, userId, value } = vote;
  const key = { messageId, userId };
  const stored = await dataModel('boardVote').findOne(key, { value: 1 }).session(session).lean();

  if (!stored) {
    await dataModel('boardVote').create([vote], { session });
    return value;
  }

  if (toPartialRow('boardVote', stored, ['value']).value === value) {
    await dataModel('boardVote').deleteOne(key).session(session);
    return 0;
  }

  // Mongoose drops a `createdAt` from an update unless its stamps are off.
  await dataModel('boardVote')
    .updateOne(key, { $set: { value, createdAt: new Date() } }, { timestamps: false })
    .session(session);
  return value;
};

/**
 * Data-access layer for the votes on board messages (ADR-0032). A member
 * holds at most one vote on a message (a unique index on the message and the
 * member), and the message carries the count each way. Declared through
 * `repository()` (ADR-0037), so every method's failure leaves as a
 * `DataError`.
 */
export const BoardVoteRepository = repository({
  /**
   * Cast a vote: a first one is stored, the same one again is taken back, the
   * other one switches. The message's counts are rewritten in the same
   * transaction. It claims the voter's member row first, so no vote is
   * stored once the voter is removed from the board. Then it writes the
   * message row, before the vote: two votes on one message, or one member's
   * double click, then conflict and run in turn, so neither a count nor the
   * one-vote rule can be raced.
   *
   * @throws DataError `NOT_FOUND` when the message does not exist.
   *   `INVALID_INPUT`, in words written for them, when the voter was removed
   *   from the board.
   */
  cast: async (vote: CastBoardVoteData): Promise<BoardVoteOutcome> =>
    runTransaction(async (session) => {
      await claimWritingMember(vote.userId, session);
      await claimRow('boardMessage', { _id: vote.messageId }, new Date(), session).orFail();
      const myVote = await writeVote(vote, session);
      const counts = await recountVotes(vote.messageId, session);

      return { ...counts, myVote };
    }),

  /** One member's votes on the named messages. */
  findByUser: async (userId: string, messageIds: string[]): Promise<BoardVoteRecord[]> => {
    if (messageIds.length === 0) {
      return [];
    }

    const stored = await dataModel('boardVote')
      .find({ userId, messageId: { $in: messageIds } }, projectionOf(VOTE_FIELDS))
      .lean();
    return stored.map((vote) => toPartialRow('boardVote', vote, VOTE_FIELDS));
  },

  /** How many votes were cast in each topic since a moment. */
  countByTopicSince: async (since: Date): Promise<BoardTopicActivity[]> =>
    countByTopic('boardVote', { createdAt: { $gte: since } }),
});
