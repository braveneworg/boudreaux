/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { publishedAttachmentKey } from '@fakefour/job-contract';

import { planClearing, type ClearingPlan } from '../plan/clearing';
import { ALL_BOTS } from './accounts';

import type { ToolDatabase } from '../../database/open-database';
import type { ClearedFiles } from './cleared-files';

/** How many rows one command names: a list of ten thousand ids is a slow one. */
const BATCH = 500;

/** What a clearing deletes, and what it leaves for a member's sake. */
export interface Clearing extends ClearingPlan {
  /** What each file the bots uploaded is kept under: the upload, and the copies made of it. */
  files: Array<{ uploadKey: string; copyKeys: string[] }>;
}

const batchesOf = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, index) =>
    items.slice(index * BATCH, (index + 1) * BATCH)
  );

/** The files of the messages that go, and of what a bot uploaded and never posted. */
const readFiles = async (
  database: ToolDatabase,
  { messageIds }: ClearingPlan,
  botIds: readonly string[]
): Promise<Clearing['files']> => {
  const going = new Set(messageIds);
  const own = { authorId: { $in: botIds } };
  const [pictures, attachments] = await Promise.all([
    database.find('boardPicture', own),
    database.find('boardAttachment', own),
  ]);
  return [...pictures.map((row) => ({ ...row, posterKey: null })), ...attachments]
    .filter(({ messageId }) => !messageId || going.has(messageId))
    .map(({ uploadKey, copyKey, cardKey, posterKey }) => ({
      uploadKey,
      copyKeys: [copyKey, cardKey, posterKey].filter((key) => typeof key === 'string'),
    }));
};

/** Reads what clearing the board would delete. It changes nothing. */
export const readClearing = async (database: ToolDatabase): Promise<Clearing> => {
  const botIds = (await database.find('user', ALL_BOTS)).map(({ id }) => id);
  const topics = await database.find('boardTopic', { creatorId: { $in: botIds } });
  const [inTheirTopics, theirs] = await Promise.all([
    database.find('boardMessage', { topicId: { $in: topics.map(({ id }) => id) } }),
    database.find('boardMessage', { authorId: { $in: botIds } }),
  ]);
  // A description is its topic's: it goes, or stays, with it.
  const messages = new Map(
    [...inTheirTopics, ...theirs]
      .filter(({ isDescription }) => !isDescription)
      .map(({ id, topicId, authorId, parentId }) => [
        id,
        { id, topicId, authorId, parentId: parentId ?? null },
      ])
  );
  const plan = planClearing({ botIds, topics, messages: [...messages.values()] });

  return { ...plan, files: await readFiles(database, plan, botIds) };
};

/** Counts again the public messages of topics that stay, as the site does. */
export const recount = async (
  database: ToolDatabase,
  topicIds: readonly string[]
): Promise<void> => {
  for (const topicId of topicIds) {
    const left = await database.find('boardMessage', { topicId, status: 'APPROVED' });
    const shown = left.filter(
      ({ isDescription, hiddenAt, archivedAt, threadArchivedAt, topicArchivedAt }) =>
        !isDescription && !hiddenAt && !archivedAt && !threadArchivedAt && !topicArchivedAt
    );
    await database.update('boardTopic', { _id: topicId }, { replyCount: shown.length });
  }
};

/**
 * Deletes what was read. The files go first: a clearing that stops halfway
 * still finds the rows that name the rest, and can be started again. The
 * topics go one at a time, each with all that is in it, so that nobody finds
 * one that is empty. `afterTopic` is waited for after each.
 */
export const applyClearing = async (
  database: ToolDatabase,
  { files, messageIds, topicIds, botIds, kept }: Clearing,
  { store, afterTopic }: { store: ClearedFiles; afterTopic?: () => Promise<void> }
): Promise<void> => {
  const copyKeys = files.flatMap((file) => file.copyKeys);
  await store.remove('media', copyKeys.map(publishedAttachmentKey));
  await store.remove('uploads', [...files.map(({ uploadKey }) => uploadKey), ...copyKeys]);

  for (const topicId of topicIds) {
    await database.purge('boardTopic', { _id: topicId });
    await afterTopic?.();
  }
  for (const ids of batchesOf(messageIds)) {
    await database.purge('boardMessage', { _id: { $in: ids } });
  }
  await recount(database, kept.topicIds);
  if (botIds.length > 0) await database.purge('user', { _id: { $in: botIds } });
};
