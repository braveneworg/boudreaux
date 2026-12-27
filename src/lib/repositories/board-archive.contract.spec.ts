/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { deleteRows, insertRow, readRow } from '@/test-utils/contract-db/contract-database';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: archiving a topic, a thread or a reply hides exactly that on a
// real MongoDB, and restoring it shows exactly that again. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-26T09:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';
const readerOf = (name: string) => ({ id: idOf(name), isModerator: false });

const newTopic = async (name: string): Promise<string> => {
  const { id } = await BoardTopicRepository.create({
    creatorId: idOf('ann'),
    title: `${prefix}${name}`,
    description: '',
    category: 'GENERAL',
    tags: [],
    accent: 'yellow',
  });
  return id;
};

const post = async (
  topicId: string,
  author: string,
  over: Partial<CreateBoardMessageData> = {}
): Promise<string> => {
  const { id } = await BoardMessageRepository.create({
    topicId,
    authorId: idOf(author),
    parentId: null,
    bodyHtml: '<p>contract</p>',
    bodyText: `${prefix}text`,
    hasLink: false,
    status: 'APPROVED',
    ...over,
  });
  return id;
};

const pageIds = async (topicId: string, reader: string | null): Promise<string[]> => {
  const viewer = reader === null ? null : readerOf(reader);
  const page = await BoardMessageRepository.findPage(topicId, viewer, 9);
  return page.map(({ id }) => id);
};

const topicCount = async (id: string): Promise<number> =>
  (await readRow('boardTopic', id, ['replyCount'])).replyCount;

const replyCount = async (id: string): Promise<number> =>
  (await readRow('boardMessage', id, ['replyCount'])).replyCount;

beforeAll(async () => {
  for (const name of ['ann', 'bob', 'mod']) {
    const id = await insertRow('user', {
      email: `${prefix}${name}@example.com`,
      username: `${prefix}${name}`,
    });
    userIds.set(name, id);
  }
});

afterAll(async () => {
  const mine = [...userIds.values()];
  await deleteRows('boardMessage', { authorId: mine });
  await deleteRows('boardTopic', { creatorId: mine });
  await deleteRows('boardMember', { userId: mine });
  await deleteRows('user', { id: mine });
});

describe('archiving a thread (Docker Mongo contract)', () => {
  it('takes the message and its replies out of the page and the counts', async () => {
    const topicId = await newTopic('thread');
    const starter = await post(topicId, 'ann');
    await post(topicId, 'bob', { parentId: starter });

    await BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT);

    expect([await pageIds(topicId, null), await topicCount(topicId)]).toEqual([[], 0]);
  });

  it('leaves the message to its author alone', async () => {
    const topicId = await newTopic('author');
    const starter = await post(topicId, 'ann');

    await BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT);

    expect([await pageIds(topicId, 'ann'), await pageIds(topicId, 'bob')]).toEqual([[starter], []]);
  });

  it('shows the thread again when restored, but not a reply archived by itself', async () => {
    const topicId = await newTopic('restore-thread');
    const starter = await post(topicId, 'ann');
    await post(topicId, 'bob', { parentId: starter });
    const archivedAlone = await post(topicId, 'bob', { parentId: starter });
    await BoardArchiveRepository.archiveMessage(archivedAlone, idOf('mod'), AT);
    await BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT);

    await BoardArchiveRepository.restoreMessage(starter);

    expect([
      await pageIds(topicId, null),
      await replyCount(starter),
      await topicCount(topicId),
    ]).toEqual([[starter], 1, 2]);
  });

  it('answers that a message archived already was not archived again', async () => {
    const starter = await post(await newTopic('twice'), 'ann');
    await BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT);

    await expect(BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT)).resolves.toBe(
      false
    );
  });
});

describe('archiving a topic (Docker Mongo contract)', () => {
  it('takes the topic off the list, for its creator too', async () => {
    const topicId = await newTopic('topic');
    await post(topicId, 'bob');

    await BoardArchiveRepository.archiveTopic(topicId, idOf('mod'), AT);

    await expect(BoardTopicRepository.findListedById(topicId)).resolves.toBeNull();
  });

  it('leaves no placeholder of a thread that has replies, for anyone', async () => {
    const topicId = await newTopic('no-placeholder');
    const starter = await post(topicId, 'ann');
    await post(topicId, 'bob', { parentId: starter });

    await BoardArchiveRepository.archiveTopic(topicId, idOf('mod'), AT);

    expect([await pageIds(topicId, null), await pageIds(topicId, 'ann')]).toEqual([[], []]);
  });

  it('takes its held messages out of the moderators’ queue', async () => {
    const topicId = await newTopic('held');
    await post(topicId, 'bob', { status: 'HELD' });

    await BoardArchiveRepository.archiveTopic(topicId, idOf('mod'), AT);

    const held = await BoardModerationRepository.findHeld(200);
    expect(held.filter((message) => message.topicId === topicId)).toEqual([]);
  });

  it('shows it all again when restored, but not a thread archived by itself', async () => {
    const topicId = await newTopic('restore-topic');
    const kept = await post(topicId, 'ann');
    await post(topicId, 'bob', { parentId: kept });
    const archivedAlone = await post(topicId, 'bob');
    await BoardArchiveRepository.archiveMessage(archivedAlone, idOf('mod'), AT);
    await BoardArchiveRepository.archiveTopic(topicId, idOf('mod'), AT);

    await BoardArchiveRepository.restoreTopic(topicId);

    const listed = await BoardTopicRepository.findListedById(topicId);
    expect([listed?.replyCount, await pageIds(topicId, null)]).toEqual([2, [kept]]);
  });

  it('keeps a removed member’s messages hidden when the topic is restored', async () => {
    const topicId = await newTopic('removed-member');
    const kept = await post(topicId, 'ann');
    await post(topicId, 'bob');
    await BoardArchiveRepository.archiveTopic(topicId, idOf('mod'), AT);
    await BoardModerationRepository.removeMember(idOf('bob'), idOf('mod'), AT);

    await BoardArchiveRepository.restoreTopic(topicId);
    const page = await pageIds(topicId, null);
    await BoardModerationRepository.restoreMember(idOf('bob'));

    expect(page).toEqual([kept]);
  });

  it('answers that a topic nobody archived was not restored', async () => {
    const topicId = await newTopic('never-archived');

    await expect(BoardArchiveRepository.restoreTopic(topicId)).resolves.toBe(false);
  });
});

describe('what a file decision reads (Docker Mongo contract)', () => {
  it('finds the approved messages of a topic, replies included, as each stands', async () => {
    const topicId = await newTopic('standings');
    const starter = await post(topicId, 'ann');
    const reply = await post(topicId, 'bob', { parentId: starter });
    await post(topicId, 'bob', { status: 'HELD' });
    await BoardArchiveRepository.archiveMessage(starter, idOf('mod'), AT);

    const found = await BoardArchiveRepository.findApprovedIn({ kind: 'topic', id: topicId });

    expect(
      found.map(({ id, archivedAt, threadArchivedAt }) => [id, archivedAt, threadArchivedAt])
    ).toEqual([
      [starter, AT, null],
      [reply, null, AT],
    ]);
  });

  it('finds a thread’s message and its replies, and nothing beside them', async () => {
    const topicId = await newTopic('standings-thread');
    const starter = await post(topicId, 'ann');
    const reply = await post(topicId, 'bob', { parentId: starter });
    await post(topicId, 'bob');

    const found = await BoardArchiveRepository.findApprovedIn({ kind: 'message', id: starter });

    expect(found.map(({ id }) => id)).toEqual([starter, reply]);
  });
});
