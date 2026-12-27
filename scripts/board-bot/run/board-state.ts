/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import type { BoardCategory } from '@/lib/constants/board-categories';

import { BOT_ADDRESS_ENDING } from '../plan/cast';
import { UNWANTED_ADDRESS } from '../plan/compose';

import type { ToolDatabase } from '../../database/open-database';
import type { Written } from '../plan/calendar';
import type { HeldPost } from '../plan/decisions';
import type { ThreadState } from '../plan/replies';
import type { Targets } from '../plan/targets';
import type { TopicState } from '../plan/threads';
import type { CastVote } from '../plan/votes';

/** What the bots have on the board: all a planner is told. */
export interface BoardState {
  /** Each bot's user id, by its username. */
  ids: ReadonlyMap<string, string>;
  topics: ReadonlyArray<TopicState & { title: string }>;
  /** Their threads that every reader can see. */
  threads: ReadonlyArray<ThreadState & { text: string }>;
  held: readonly HeldPost[];
  have: Pick<Targets, 'links' | 'pictures' | 'unwanted'>;
  /** The file names of the clips on the board. */
  clips: readonly string[];
  votes: readonly CastVote[];
  /** Everything they wrote, shown or not. */
  already: ReadonlyArray<Written & { text: string }>;
}

interface StoredMessage {
  _id: Types.ObjectId;
  topicId: Types.ObjectId;
  authorId: Types.ObjectId;
  parentId?: Types.ObjectId | null;
  bodyText: string;
  hasLink?: boolean;
  status: string;
  hiddenAt?: Date | null;
  archivedAt?: Date | null;
  threadArchivedAt?: Date | null;
  topicArchivedAt?: Date | null;
  replyCount?: number;
  isDescription?: boolean;
  createdAt: Date;
}

const isShown = (message: StoredMessage): boolean =>
  message.status === 'APPROVED' &&
  !message.hiddenAt &&
  !message.archivedAt &&
  !message.threadArchivedAt &&
  !message.topicArchivedAt;

const isUnwanted = ({ bodyText }: StoredMessage): boolean => bodyText.includes(UNWANTED_ADDRESS);

const startsThread = ({ parentId, isDescription }: StoredMessage): boolean =>
  !parentId && isDescription !== true;

/**
 * Reads what the bots have on the board. It reads nothing of a member's but
 * the replies counted on a bot's own thread.
 */
export const readBoard = async (database: ToolDatabase): Promise<BoardState> => {
  const { db } = await database.connection();
  if (!db) throw new Error('The database is not open');
  const bots = (await database.find('user', { email: { $regex: `${BOT_ADDRESS_ENDING}$` } })).map(
    ({ id, username }) => ({ id, username: username ?? '' })
  );
  const own = { $in: bots.map(({ id }) => new Types.ObjectId(id)) };
  const nameOf = new Map(bots.map(({ id, username }) => [id, username]));

  const [topics, messages, pictures, attachments, votes] = await Promise.all([
    db
      .collection<{ _id: Types.ObjectId; category: BoardCategory; title: string; createdAt: Date }>(
        'boardTopics'
      )
      .find({ creatorId: own, archivedAt: null }, { sort: { _id: 1 } })
      .toArray(),
    db
      .collection<StoredMessage>('boardMessages')
      .find({ authorId: own }, { projection: { bodyHtml: 0 }, sort: { _id: 1 } })
      .toArray(),
    db
      .collection<{ messageId: Types.ObjectId }>('boardPictures')
      .find({ authorId: own, messageId: { $type: 'objectId' } })
      .toArray(),
    db
      .collection<{ messageId: Types.ObjectId; fileName: string }>('boardAttachments')
      .find({ authorId: own, messageId: { $type: 'objectId' } })
      .toArray(),
    db
      .collection<{ messageId: Types.ObjectId; userId: Types.ObjectId }>('boardVotes')
      .find({ userId: own })
      .toArray(),
  ]);

  const threads = messages.filter((message) => startsThread(message) && isShown(message));
  const shown = new Set(threads.map(({ _id }) => _id.toHexString()));
  const authorOf = (id: Types.ObjectId): string => nameOf.get(id.toHexString()) ?? '';

  return {
    ids: new Map(bots.map(({ id, username }) => [username, id])),
    topics: topics.map(({ _id, category, title, createdAt }) => ({
      id: _id.toHexString(),
      category,
      title,
      at: createdAt,
      have: threads.filter(({ topicId }) => topicId.equals(_id)).length,
    })),
    threads: threads.map(({ _id, topicId, authorId, createdAt, replyCount, bodyText }) => ({
      id: _id.toHexString(),
      topicId: topicId.toHexString(),
      author: authorOf(authorId),
      at: createdAt,
      replies: Number(replyCount ?? 0),
      text: bodyText,
    })),
    held: messages
      .filter(({ status, isDescription }) => status === 'HELD' && isDescription !== true)
      .map(({ _id, topicId, createdAt, bodyText }) => ({
        id: _id.toHexString(),
        topicId: topicId.toHexString(),
        at: createdAt,
        text: bodyText,
      })),
    have: {
      links: threads.filter((message) => message.hasLink === true && !isUnwanted(message)).length,
      pictures: new Set(
        pictures
          .map(({ messageId }) => messageId.toHexString())
          .filter((messageId) => shown.has(messageId))
      ).size,
      unwanted: messages.filter((message) => message.status === 'REMOVED' && isUnwanted(message))
        .length,
    },
    clips: attachments
      .filter(({ messageId }) => shown.has(messageId.toHexString()))
      .map(({ fileName }) => fileName),
    votes: votes.map(({ messageId, userId }) => ({
      messageId: messageId.toHexString(),
      voter: authorOf(userId),
    })),
    already: messages.map(({ authorId, createdAt, bodyText }) => ({
      author: authorOf(authorId),
      at: createdAt,
      text: bodyText,
    })),
  };
};
