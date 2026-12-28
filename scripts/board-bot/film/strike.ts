/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { readBotIds } from '../run/accounts';
import { recountMessages, recountTopics } from '../run/recount';

import type { ToolDatabase } from '../../database/open-database';

/** Takes what the bots did on film, since a moment, off the board again: topics, messages, votes. */
export const strikeSet = async (database: ToolDatabase, since: Date): Promise<void> => {
  const bots = { $in: await readBotIds(database) };
  const filmed = { createdAt: { $gte: since } };
  await database.purge('boardTopic', { creatorId: bots, ...filmed });
  const messages = await database.find('boardMessage', { authorId: bots, ...filmed });
  const votes = await database.find('boardVote', { userId: bots, ...filmed });

  await database.purge('boardVote', { userId: bots, ...filmed });
  if (messages.length > 0) {
    await database.purge('boardMessage', { _id: { $in: messages.map(({ id }) => id) } });
  }
  const answered = messages.map(({ parentId }) => parentId).filter((id) => typeof id === 'string');
  await recountTopics(database, [...new Set(messages.map(({ topicId }) => topicId))]);
  await recountMessages(database, [
    ...new Set([...answered, ...votes.map(({ messageId }) => messageId)]),
  ]);
};
