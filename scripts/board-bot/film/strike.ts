/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ALL_BOTS } from '../run/accounts';
import { recount } from '../run/clear';

import type { ToolDatabase } from '../../database/open-database';

/** Takes what the bots started and posted on film, since a moment, off the board again. */
export const strikeSet = async (database: ToolDatabase, since: Date): Promise<void> => {
  const bots = (await database.find('user', ALL_BOTS)).map(({ id }) => id);
  const filmed = { createdAt: { $gte: since } };
  await database.purge('boardTopic', { creatorId: { $in: bots }, ...filmed });
  const messages = await database.find('boardMessage', { authorId: { $in: bots }, ...filmed });
  if (messages.length === 0) return;

  await database.purge('boardMessage', { _id: { $in: messages.map(({ id }) => id) } });
  const topicIds = [...new Set(messages.map(({ topicId }) => topicId))];
  await recount(database, topicIds);
};
