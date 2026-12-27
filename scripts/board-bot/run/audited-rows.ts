/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ALL_BOTS } from './accounts';

import type { ToolDatabase } from '../../database/open-database';
import type { AuditedRows } from '../plan/audit';

/** Reads the rows of the bots' own that the audit judges, as they are stored. */
export const readAuditedRows = async (database: ToolDatabase): Promise<AuditedRows> => {
  const users = await database.find('user', ALL_BOTS);
  const own = { $in: users.map(({ id }) => id) };
  const [topics, messages, votes] = await Promise.all([
    database.find('boardTopic', { creatorId: own }),
    database.find('boardMessage', { authorId: own }),
    database.find('boardVote', { userId: own }),
  ]);

  return {
    accounts: users.map(({ id, username, createdAt }) => ({
      id,
      username: username ?? '',
      at: createdAt,
    })),
    topics: topics.map(({ id, creatorId, createdAt }) => ({ id, creatorId, at: createdAt })),
    messages: messages
      .filter(({ isDescription }) => !isDescription)
      .map(({ id, topicId, authorId, parentId, createdAt, decidedAt, bodyText }) => ({
        id,
        topicId,
        authorId,
        parentId: parentId ?? null,
        at: createdAt,
        decidedAt: decidedAt ?? null,
        text: bodyText,
      })),
    votes: votes.map(({ messageId, userId, createdAt }) => ({ messageId, userId, at: createdAt })),
  };
};
