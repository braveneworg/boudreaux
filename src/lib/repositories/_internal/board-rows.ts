/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { projectionOf, toPartialRow, toRow, type Row } from '@fakefour/data-models';

import { dataModel } from '@/lib/mongoose';
import type {
  BoardAuthorRecord,
  BoardMessageInTopicRecord,
  BoardMessageRecord,
  BoardMessageWithAuthorRecord,
} from '@/lib/types/domain/board-records';
import { DataError } from '@/lib/types/domain/errors';

import { joinRows } from './join-rows';
import { readFullPage } from './read-full-page';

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
 * transaction when it has one, so no row names an author nobody can read.
 * Fails with UNKNOWN when they are not stored: a member is shown the message
 * of a NOT_FOUND, and this one is not written for them.
 */
export const requireAuthor = async (
  id: string,
  session?: ClientSession
): Promise<BoardAuthorRecord> => {
  const [author] = await findAuthors({ _id: id }, session);
  if (!author) {
    throw new DataError('UNKNOWN', 'The author is not stored');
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
  return joinRows(
    messages,
    authors,
    ({ authorId }) => authorId,
    (message, author) => ({ ...message, author })
  );
};

/** Stored messages, each with its author and its topic's title, without those that lack either. */
const withTopics = async (stored: object[]): Promise<BoardMessageInTopicRecord[]> => {
  const messages = await withAuthors(stored);
  const topics = await dataModel('boardTopic')
    .find({ _id: { $in: messages.map(({ topicId }) => topicId) } }, projectionOf(['id', 'title']))
    .lean();
  const titles = new Map(topics.map(({ _id, title }) => [String(_id), title]));
  return joinRows(
    messages,
    titles,
    ({ topicId }) => topicId,
    (message, title) => ({ ...message, topic: { title } })
  );
};

/** The first `take` messages a filter finds in an order, as `show` answers them. */
const findShown = async <T>(
  filter: object,
  order: BoardMessageOrder,
  take: number,
  show: (stored: object[]) => Promise<T[]>
): Promise<T[]> =>
  readFullPage(
    { skip: 0, take },
    async (skip, limit) =>
      dataModel('boardMessage').find(filter).sort(order).skip(skip).limit(limit).lean(),
    show
  );

/** The first `take` messages a filter finds in an order, each with its author. */
export const findMessages = async (
  filter: object,
  order: BoardMessageOrder,
  take: number
): Promise<BoardMessageWithAuthorRecord[]> => findShown(filter, order, take, withAuthors);

/** {@link findMessages}, each with its topic's title too: a search or queue row. */
export const findMessagesInTopics = async (
  filter: object,
  order: BoardMessageOrder,
  take: number
): Promise<BoardMessageInTopicRecord[]> => findShown(filter, order, take, withTopics);
