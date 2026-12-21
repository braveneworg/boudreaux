/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataModel } from '@/lib/mongoose';
import type {
  BoardAuthorRecord,
  BoardMessageInTopicRecord,
  BoardMessageRecord,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';

import { projectionOf, toPartialRow, toRow, type Row } from './stored-rows';

import type { AssertExact } from './drift';
import type { ClientSession } from 'mongoose';

/**
 * The reads the board repositories share (ADR-0032): a message with its
 * author, one with its topic's title too, and the authors themselves. A
 * drift guard holds each hand-written record to the stored row.
 */

/** What a board read carries of a user; the email never leaves the server. */
const AUTHOR_FIELDS = ['id', 'username', 'email'] as const;

type _AuthorDrift = AssertExact<
  BoardAuthorRecord,
  Pick<Row<'user'>, (typeof AUTHOR_FIELDS)[number]>
>;
const _authorDrift: _AuthorDrift = true;

type _MessageDrift = AssertExact<BoardMessageRecord, Row<'boardMessage'>>;
const _messageDrift: _MessageDrift = true;

/** What a board row shows of each user a filter finds, in no promised order. */
export const findAuthors = async (
  filter: object,
  session: ClientSession | null = null
): Promise<BoardAuthorRecord[]> => {
  const stored = await dataModel('user')
    .find(filter, projectionOf(AUTHOR_FIELDS))
    .session(session)
    .lean();
  return stored.map((user) => toPartialRow('user', user, AUTHOR_FIELDS));
};

/** What a board row shows of each named user, by id. */
export const authorsById = async (ids: string[]): Promise<Map<string, BoardAuthorRecord>> => {
  const authors = await findAuthors({ _id: { $in: ids } });
  return new Map(authors.map((author) => [author.id, author]));
};

/**
 * The author of a row about to be written or just read, inside the write's
 * transaction when it has one. Fails with NOT_FOUND when they are not
 * stored, so no row names an author nobody can read.
 */
export const requireAuthor = async (
  id: string,
  session?: ClientSession
): Promise<BoardAuthorRecord> => {
  const [author] = await findAuthors({ _id: id }, session);
  if (!author) {
    throw new DataError('NOT_FOUND', 'The author is not stored');
  }
  return author;
};

/** Newest message first. The id breaks a tie between two written in the same instant. */
export const boardNewestFirst = { createdAt: -1, _id: -1 } as const;

/** Oldest message first, with the same tie-break. */
export const boardOldestFirst = { createdAt: 1, _id: 1 } as const;

type BoardMessageOrder = typeof boardNewestFirst | typeof boardOldestFirst;

/** Stored messages, each with its author. One whose author is not stored is left out. */
export const withAuthors = async (stored: object[]): Promise<BoardMessageWithAuthorRecord[]> => {
  const messages = stored.map((message) => toRow('boardMessage', message));
  const authors = await authorsById(messages.map(({ authorId }) => authorId));
  return messages.flatMap((message) => {
    const author = authors.get(message.authorId);
    return author ? [{ ...message, author }] : [];
  });
};

/** The first `take` messages a filter finds in an order, each with its author. */
export const findMessages = async (
  filter: object,
  order: BoardMessageOrder,
  take: number
): Promise<BoardMessageWithAuthorRecord[]> => {
  // MongoDB reads a limit of 0 as no limit.
  if (take === 0) return [];
  return withAuthors(await dataModel('boardMessage').find(filter).sort(order).limit(take).lean());
};

/** {@link findMessages}, each with its topic's title too: a search or queue row. */
export const findMessagesInTopics = async (
  filter: object,
  order: BoardMessageOrder,
  take: number
): Promise<BoardMessageInTopicRecord[]> => {
  const messages = await findMessages(filter, order, take);
  const topics = await dataModel('boardTopic')
    .find({ _id: { $in: messages.map(({ topicId }) => topicId) } }, projectionOf(['id', 'title']))
    .lean();
  const titles = new Map(topics.map(({ _id, title }) => [String(_id), title]));
  return messages.flatMap((message) => {
    const title = titles.get(message.topicId);
    return title === undefined ? [] : [{ ...message, topic: { title } }];
  });
};
