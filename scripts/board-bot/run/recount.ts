/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { boundModel, type ModelKey } from '@fakefour/data-models';

import { boardMessageFilter } from '@/lib/repositories/_internal/board-message-filter';

import type { ToolDatabase } from '../../database/open-database';
import type { ClientSession, Model } from 'mongoose';

type Fields = Record<string, unknown>;

/** One count: of the rows of a model that a row's id leads to, under a field of that row. */
type Counted = Record<string, { of: ModelKey; where: (id: string) => Fields }>;

const TOPIC: Counted = {
  replyCount: {
    of: 'boardMessage',
    where: (topicId) => ({ topicId, ...boardMessageFilter.listed }),
  },
};

const MESSAGE: Counted = {
  replyCount: {
    of: 'boardMessage',
    where: (parentId) => ({ parentId, ...boardMessageFilter.public }),
  },
  upCount: { of: 'boardVote', where: (messageId) => ({ messageId, value: 1 }) },
  downCount: { of: 'boardVote', where: (messageId) => ({ messageId, value: -1 }) },
};

/**
 * Counts each row afresh, as the site does (`_internal/board-counts.ts`): the
 * count and the write in one transaction, so that a member who posts or votes
 * meanwhile is counted too. A row that is gone is passed over.
 */
const recount = async (
  database: ToolDatabase,
  key: ModelKey,
  { ids, counted }: { ids: readonly string[]; counted: Counted }
): Promise<void> => {
  const connection = await database.connection();
  // Safe: the same models, their document types widened so one function serves them all.
  const modelOf = (name: ModelKey): Model<Fields> =>
    boundModel(connection, name) as unknown as Model<Fields>;

  const countAfresh = async (id: string, session: ClientSession): Promise<void> => {
    const counts: Array<[string, number]> = [];
    // One after another: the operations of a transaction share one session.
    for (const [field, { of, where }] of Object.entries(counted)) {
      counts.push([field, await modelOf(of).countDocuments(where(id)).session(session)]);
    }
    await modelOf(key)
      .updateOne({ _id: id }, { $set: Object.fromEntries(counts) })
      .session(session);
  };

  for (const id of ids) {
    await connection.transaction((session) => countAfresh(id, session));
  }
};

/** Counts the public messages of topics afresh. */
export const recountTopics = (database: ToolDatabase, ids: readonly string[]): Promise<void> =>
  recount(database, 'boardTopic', { ids, counted: TOPIC });

/** Counts the replies and the votes of messages afresh. */
export const recountMessages = (database: ToolDatabase, ids: readonly string[]): Promise<void> =>
  recount(database, 'boardMessage', { ids, counted: MESSAGE });
