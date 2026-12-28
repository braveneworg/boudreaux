/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { planClearing, type ClearingPlan } from '../plan/clearing';
import { readBotIds } from './accounts';
import { readBotFiles, removeFiles, type BotFile } from './bot-files';
import { recountMessages, recountTopics } from './recount';
import { deleteBots, deleteMessagesOfBots, deleteTopicOfBots, readAnswered } from './spare-members';

import type { ToolDatabase } from '../../database/open-database';
import type { ClearedFiles } from './cleared-files';

/** How many messages one transaction deletes. */
const BATCH = 500;

/** What a clearing deletes, and what it leaves for a member's sake. */
export interface Clearing extends ClearingPlan {
  /** The files of the messages that go, and of what a bot uploaded and never posted. */
  files: BotFile[];
}

/** Deletes the files from where they are kept, and tells of each topic that went. */
interface ClearingTools {
  store: ClearedFiles;
  /** Waited for after each topic. */
  afterTopic?: () => Promise<void>;
}

const batchesOf = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) =>
    items.slice(index * BATCH, (index + 1) * BATCH)
  );

/** Reads what clearing the board would delete. It changes nothing. */
export const readClearing = async (database: ToolDatabase): Promise<Clearing> => {
  const botIds = await readBotIds(database);
  const topics = await database.find('boardTopic', { creatorId: { $in: botIds } });
  const [inTheirTopics, theirs] = await Promise.all([
    database.find('boardMessage', { topicId: { $in: topics.map(({ id }) => id) } }),
    database.find('boardMessage', { authorId: { $in: botIds } }),
  ]);
  // A description is its topic's: it goes, or stays, with it.
  const [descriptions, messages] = [true, false].map((isDescription) => [
    ...new Map(
      [...inTheirTopics, ...theirs]
        .filter((message) => (message.isDescription ?? false) === isDescription)
        .map(({ id, topicId, authorId, parentId }) => [
          id,
          { id, topicId, authorId, parentId: parentId ?? null },
        ])
    ).values(),
  ]);
  const plan = planClearing({ botIds, topics, messages });

  const goingTopics = new Set(plan.topicIds);
  const going = new Set([
    ...plan.messageIds,
    ...descriptions.filter(({ topicId }) => goingTopics.has(topicId)).map(({ id }) => id),
  ]);
  const files = await readBotFiles(database, botIds);
  return { ...plan, files: files.filter(({ messageId }) => !messageId || going.has(messageId)) };
};

/**
 * Deletes what the bots made. The topics go one at a time, each with all
 * that is in it, so that nobody finds one that is empty. The files of each
 * go just before it: a clearing that stops halfway still finds the rows that
 * name the rest, and can be started again. What a member writes in or
 * answers meanwhile is left.
 */
export const applyClearing = async (
  database: ToolDatabase,
  { store, afterTopic }: ClearingTools
): Promise<void> => {
  const { topicIds, messageIds, files, ...plan } = await readClearing(database);
  const botIds = [...plan.botIds, ...plan.kept.botIds];
  const filesOf = Map.groupBy(files, ({ messageId }) => messageId);
  const removeFilesOf = (ids: ReadonlyArray<string | null>): Promise<void> =>
    removeFiles(
      store,
      ids.flatMap((id) => filesOf.get(id) ?? [])
    );

  for (const topicId of topicIds) {
    const inIt = await database.find('boardMessage', { topicId });
    if (inIt.every(({ authorId }) => botIds.includes(authorId))) {
      await removeFilesOf(inIt.map(({ id }) => id));
      await deleteTopicOfBots(database, topicId, botIds);
    }
    await afterTopic?.();
  }
  for (const ids of batchesOf(messageIds)) {
    const answered = await readAnswered(database, botIds);
    await removeFilesOf(ids.filter((id) => !answered.has(id)));
    await deleteMessagesOfBots(database, ids, botIds);
  }
  await removeFilesOf([null]);
  const waiting = { authorId: { $in: botIds }, messageId: null };
  await database.purge('boardPicture', waiting);
  await database.purge('boardAttachment', waiting);

  // Read again: a bot whose words a member built on meanwhile stays with them.
  const left = await readClearing(database);
  await deleteBots(database, left.botIds);
  await recountTopics(database, left.kept.topicIds);
  await recountMessages(database, left.kept.messageIds);
};
