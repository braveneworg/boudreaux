/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import type { BoardCategory } from '@/lib/constants/board-categories';
import { boardMessageFilter } from '@/lib/repositories/_internal/board-message-filter';

import { UNWANTED_ADDRESS } from '../plan/compose';
import { ALL_BOTS } from './accounts';

import type { ToolDatabase } from '../../database/open-database';
import type { Written } from '../plan/calendar';
import type { HeldMessage } from '../plan/decisions';
import type { ThreadState } from '../plan/replies';
import type { Targets } from '../plan/targets';
import type { TopicState } from '../plan/threads';
import type { CastVote } from '../plan/votes';

/** What the bots have on the board: all a planner is told. */
export interface BoardState {
  /** Each bot's user id, by its username. */
  ids: ReadonlyMap<string, string>;
  topics: ReadonlyArray<TopicState & { title: string }>;
  /** Their threads that every reader can see. The topics count those that wait as well. */
  threads: ReadonlyArray<ThreadState & { text: string }>;
  held: readonly HeldMessage[];
  /** What is there already, waiting for a moderator or not: none of it is to be written again. */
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
  bodyText: string;
  hasLink?: boolean;
  status: string;
  decidedAt?: Date | null;
  replyCount?: number;
  isDescription?: boolean;
  createdAt: Date;
}

const isUnwanted = ({ bodyText }: StoredMessage): boolean => bodyText.includes(UNWANTED_ADDRESS);

/**
 * Reads what the bots have on the board. It reads nothing of a member's but
 * the replies counted on a bot's own thread.
 */
export const readBoard = async (database: ToolDatabase): Promise<BoardState> => {
  const { db } = await database.connection();
  if (!db) throw new Error('The database is not open');
  const bots = (await database.find('user', ALL_BOTS)).map(({ id, username }) => ({
    id,
    username: username ?? '',
  }));
  const own = { $in: bots.map(({ id }) => new Types.ObjectId(id)) };
  const nameOf = new Map(bots.map(({ id, username }) => [id, username]));

  const [topics, messages, threadIds, pictures, attachments, votes] = await Promise.all([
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
      .collection<{ _id: Types.ObjectId }>('boardMessages')
      .distinct('_id', { authorId: own, parentId: null, ...boardMessageFilter.listed }),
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

  const shown = new Set(threadIds.map((id) => id.toHexString()));
  const threads = messages.filter(({ _id }) => shown.has(_id.toHexString()));
  const waiting = messages.filter(
    ({ status, isDescription }) => status === 'HELD' && isDescription !== true
  );
  const written = [...threads, ...waiting.filter((message) => !isUnwanted(message))];
  const writtenIds = new Set(written.map(({ _id }) => _id.toHexString()));
  const authorOf = (id: Types.ObjectId): string => nameOf.get(id.toHexString()) ?? '';

  return {
    ids: new Map(bots.map(({ id, username }) => [username, id])),
    topics: topics.map(({ _id, category, title, createdAt }) => ({
      id: _id.toHexString(),
      category,
      title,
      at: createdAt,
      have: written.filter(({ topicId }) => topicId.equals(_id)).length,
    })),
    threads: threads.map(
      ({ _id, topicId, authorId, createdAt, decidedAt, replyCount, bodyText }) => ({
        id: _id.toHexString(),
        topicId: topicId.toHexString(),
        author: authorOf(authorId),
        at: decidedAt && decidedAt > createdAt ? decidedAt : createdAt,
        replies: Number(replyCount ?? 0),
        text: bodyText,
      })
    ),
    held: waiting.map(({ _id, topicId, createdAt, bodyText }) => ({
      id: _id.toHexString(),
      topicId: topicId.toHexString(),
      at: createdAt,
      text: bodyText,
    })),
    have: {
      links: written.filter((message) => message.hasLink === true && !isUnwanted(message)).length,
      pictures: new Set(
        pictures
          .map(({ messageId }) => messageId.toHexString())
          .filter((messageId) => writtenIds.has(messageId))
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
