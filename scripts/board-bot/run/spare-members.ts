/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { applyDeleteRules, boundModel } from '@fakefour/data-models';

import type { ToolDatabase } from '../../database/open-database';

/** Everything in the transaction goes, or nothing: a message that points at it goes with it. */
const TAKE = 'take';

const answersOfOthers = (botIds: readonly string[]) => ({
  parentId: { $ne: null },
  authorId: { $nin: botIds },
});

/** The ids of the messages that anybody else has answered by now. */
export const readAnswered = async (
  database: ToolDatabase,
  botIds: readonly string[]
): Promise<Set<string>> => {
  const connection = await database.connection();
  const ids = await boundModel(connection, 'boardMessage').distinct(
    'parentId',
    answersOfOthers(botIds)
  );
  return new Set(ids.map(String));
};

/**
 * Deletes a topic of the bots' with all that is in it, unless anybody else
 * has written there by now. A member who posts at this very moment writes
 * the topic's count, so one of the two waits for the other, and either their
 * message is seen here or they are told that the topic is gone.
 */
export const deleteTopicOfBots = async (
  database: ToolDatabase,
  topicId: string,
  botIds: readonly string[]
): Promise<void> => {
  const connection = await database.connection();
  await connection.transaction(async (session) => {
    const isLivedIn = await boundModel(connection, 'boardMessage')
      .exists({ topicId, authorId: { $nin: botIds } })
      .session(session);
    if (isLivedIn) return;
    await applyDeleteRules(
      connection,
      'boardTopic',
      { _id: topicId },
      { session, onRestrict: TAKE }
    );
  });
};

/** Deletes messages of the bots', but for the threads that anybody else has answered by now. */
export const deleteMessagesOfBots = async (
  database: ToolDatabase,
  messageIds: readonly string[],
  botIds: readonly string[]
): Promise<void> => {
  const connection = await database.connection();
  await connection.transaction(async (session) => {
    const answered = await boundModel(connection, 'boardMessage')
      .distinct('parentId', answersOfOthers(botIds))
      .session(session);
    await applyDeleteRules(
      connection,
      'boardMessage',
      { _id: { $in: messageIds, $nin: answered }, parentId: { $nin: answered } },
      { session, onRestrict: TAKE }
    );
  });
};

/**
 * Deletes the accounts of bots, with all that is theirs, or none of it: the
 * bots are found by their accounts, so what one left behind would never be
 * found again.
 */
export const deleteBots = async (
  database: ToolDatabase,
  botIds: readonly string[]
): Promise<void> => {
  const connection = await database.connection();
  await connection.transaction(async (session) => {
    await applyDeleteRules(
      connection,
      'user',
      { _id: { $in: botIds } },
      { session, onRestrict: TAKE }
    );
  });
};
