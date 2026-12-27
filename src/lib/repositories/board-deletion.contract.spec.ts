/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { countRows, deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardDeletionRepository } from './board-deletion-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: what an admin deletes for good is gone from a real MongoDB with
// everything that hangs on it, and nothing beside it is. Runs only under
// `pnpm run test:db`.

const run = randomUUID().slice(0, 8);
const { seed, removeSeeded } = sampleSeeder(`__contract:${run}:`);
const AT = new Date('2026-12-26T09:00:00.000Z');
const ROUNDS = 12;
const TIMEOUT_MS = 60_000;
const TAG: BoardTopicPick = { kind: 'tag', value: `old-${run}` };

const ids = { admin: '', author: '' };

const newTopic = (over: { tags?: string[]; category?: 'WRITING' } = {}): Promise<string> =>
  seed('boardTopic', { creatorId: ids.admin, ...over });

const post = async (
  topicId: string,
  parentId: string | null = null,
  status: 'APPROVED' | 'HELD' = 'APPROVED'
): Promise<string> => {
  const { id } = await BoardMessageRepository.create({
    topicId,
    authorId: ids.author,
    parentId,
    bodyHtml: '<p>contract</p>',
    bodyText: run,
    hasLink: false,
    status,
  });
  return id;
};

/**
 * Post while something is being deleted. A held message is counted nowhere,
 * so only the claim of its place makes it conflict with the delete.
 */
const postMeanwhile = (topicId: string, parentId: string | null = null): Promise<string> =>
  post(topicId, parentId, 'HELD');

const archive = (pick: BoardTopicPick): Promise<boolean> =>
  BoardArchiveRepository.archivePick(pick, ids.admin, AT);

beforeAll(async () => {
  ids.admin = await seed('user');
  ids.author = await seed('user');
});

afterAll(async () => {
  await deleteRows('boardArchivedPick', { archivedBy: ids.admin });
  await deleteRows('boardMessage', { authorId: ids.author });
  await deleteRows('boardMember', { userId: [ids.author, ids.admin] });
  await removeSeeded();
});

describe('BoardDeletionRepository.deleteTopic (Docker Mongo contract)', () => {
  it('deletes the topic, its messages, their votes and their media, and answers the media', async () => {
    const topicId = await newTopic();
    const starter = await post(topicId);
    const reply = await post(topicId, starter);
    const song = await seed('boardAttachment', { authorId: ids.author, messageId: starter });
    const photo = await seed('boardPicture', { authorId: ids.author, messageId: reply });
    await seed('boardVote', { messageId: reply, topicId, userId: ids.admin });

    const media = await BoardDeletionRepository.deleteTopic(topicId);

    expect([
      media?.attachments.map(({ id }) => id),
      media?.pictures.map(({ id }) => id),
      await countRows('boardTopic', { id: topicId }),
      await countRows('boardMessage', { topicId }),
      await countRows('boardVote', { topicId }),
      await countRows('boardAttachment', { id: song }),
      await countRows('boardPicture', { id: photo }),
    ]).toEqual([[song], [photo], 0, 0, 0, 0, 0]);
  });

  it('answers that there was none', async () => {
    await expect(BoardDeletionRepository.deleteTopic('f'.repeat(24))).resolves.toBeNull();
  });
});

describe('BoardDeletionRepository.deleteMessage (Docker Mongo contract)', () => {
  it('deletes a thread with its replies, and counts the topic again', async () => {
    const topicId = await newTopic();
    const kept = await post(topicId);
    const starter = await post(topicId);
    await post(topicId, starter);

    await BoardDeletionRepository.deleteMessage(starter);

    const page = await BoardMessageRepository.findPage(topicId, null, 9);
    const { replyCount } = await readRow('boardTopic', topicId, ['replyCount']);
    expect([
      page.map(({ id }) => id),
      replyCount,
      await countRows('boardMessage', { topicId }),
    ]).toEqual([[kept], 1, 1]);
  });

  it('deletes one reply, and counts its thread again', async () => {
    const topicId = await newTopic();
    const starter = await post(topicId);
    await post(topicId, starter);
    const reply = await post(topicId, starter);

    await BoardDeletionRepository.deleteMessage(reply);

    await expect(readRow('boardMessage', starter, ['replyCount'])).resolves.toMatchObject({
      replyCount: 1,
    });
  });

  it('deletes no description by itself', async () => {
    const topicId = await newTopic();
    const description = await seed('boardMessage', {
      topicId,
      authorId: ids.author,
      isDescription: true,
    });

    await expect(BoardDeletionRepository.deleteMessage(description)).resolves.toBeNull();
  });

  it(
    'leaves no reply behind that was written meanwhile',
    async () => {
      const topicId = await newTopic();
      for (let round = 0; round < ROUNDS; round += 1) {
        const starter = await post(topicId);
        await Promise.all([
          postMeanwhile(topicId, starter).catch(() => null),
          BoardDeletionRepository.deleteMessage(starter),
        ]);
      }

      await expect(countRows('boardMessage', { topicId })).resolves.toBe(0);
    },
    TIMEOUT_MS
  );

  it(
    'leaves no message behind in a topic deleted meanwhile',
    async () => {
      const topicIds: string[] = [];
      for (let round = 0; round < ROUNDS; round += 1) {
        const topicId = await newTopic();
        topicIds.push(topicId);
        await Promise.all([
          postMeanwhile(topicId).catch(() => null),
          BoardDeletionRepository.deleteTopic(topicId),
        ]);
      }

      await expect(countRows('boardMessage', { topicId: topicIds })).resolves.toBe(0);
    },
    TIMEOUT_MS
  );
});

describe('BoardDeletionRepository.deletePick (Docker Mongo contract)', () => {
  it('lists a deleted tag, so that no topic uses it and it cannot be restored', async () => {
    await expect(BoardDeletionRepository.deletePick(TAG, ids.admin, AT)).resolves.toBe(true);

    const restored = await BoardArchiveRepository.restorePick(TAG);
    const archived = await BoardArchiveRepository.findArchivedPicks();
    expect([restored, archived.tags.includes(TAG.value)]).toEqual([false, true]);
  });

  it.each([
    ['in use', async () => false],
    ['archived before', (pick: BoardTopicPick) => archive(pick)],
  ])('takes a tag that was %s off every topic', async (what, arrange) => {
    const pick: BoardTopicPick = { kind: 'tag', value: `${what.replaceAll(' ', '-')}-${run}` };
    const topicId = await newTopic({ tags: [pick.value, 'kept'] });
    await arrange(pick);

    await BoardDeletionRepository.deletePick(pick, ids.admin, AT);

    // Off the list, or every read would leave the tag out whether it is stored or not.
    await deleteRows('boardArchivedPick', { value: pick.value });
    const topic = await BoardTopicRepository.findListedById(topicId);
    expect(topic?.tags).toEqual(['kept']);
  });

  it('answers that one deleted already was not deleted again', async () => {
    const pick: BoardTopicPick = { kind: 'tag', value: `twice-${run}` };
    await BoardDeletionRepository.deletePick(pick, ids.admin, AT);

    await expect(BoardDeletionRepository.deletePick(pick, ids.admin, AT)).resolves.toBe(false);
  });

  it('moves the topics of a category to General', async () => {
    const topicId = await newTopic({ category: 'WRITING' });

    await BoardDeletionRepository.deletePick({ kind: 'category', value: 'WRITING' }, ids.admin, AT);

    const topic = await BoardTopicRepository.findListedById(topicId);
    const stored = await readRow('boardTopic', topicId, ['category']);
    expect([topic?.category, stored.category]).toEqual(['GENERAL', 'GENERAL']);
  });
});
