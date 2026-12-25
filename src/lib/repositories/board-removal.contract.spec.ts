/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { canSeeBoardMessage } from '@/lib/board/board-see-message';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';
import { deleteRows, insertRow, readRow } from '@/test-utils/contract-db/contract-database';

import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: removing a member from the board hides and restores exactly
// what it says on a real MongoDB, and the counts the board keeps on a row
// follow. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-17T09:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const newTopic = async (name: string, creator: string): Promise<string> => {
  const { id } = await BoardTopicRepository.create({
    creatorId: idOf(creator),
    title: `${prefix}${name}`,
    description: '',
    category: 'GENERAL',
    tags: [],
    accent: 'yellow',
  });
  return id;
};

const messageIn = (
  topicId: string,
  author: string,
  over: Partial<CreateBoardMessageData> = {}
): CreateBoardMessageData => ({
  topicId,
  authorId: idOf(author),
  parentId: null,
  bodyHtml: '<p>contract</p>',
  bodyText: `${prefix}text`,
  hasLink: false,
  status: 'APPROVED',
  ...over,
});

const topicCount = async (id: string): Promise<number> =>
  (await readRow('boardTopic', id, ['replyCount'])).replyCount;

const replyCount = async (id: string): Promise<number> =>
  (await readRow('boardMessage', id, ['replyCount'])).replyCount;

beforeAll(async () => {
  for (const name of ['ann', 'bob', 'cat', 'dee', 'mod']) {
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

describe('removing a member (Docker Mongo contract)', () => {
  it('hides their messages, recounts, and unlists a topic only they posted in', async () => {
    const own = await newTopic('bob-alone', 'bob');
    const shared = await newTopic('bob-and-others', 'bob');
    await BoardMessageRepository.create(messageIn(own, 'bob'));
    const { id: parentId } = await BoardMessageRepository.create(messageIn(shared, 'ann'));
    await BoardMessageRepository.create(messageIn(shared, 'bob', { parentId }));

    await BoardModerationRepository.removeMember(idOf('bob'), idOf('mod'), AT);

    expect({
      own: await BoardTopicRepository.findListedById(own),
      sharedCount: await topicCount(shared),
      replies: await replyCount(parentId),
      seenByBob: await BoardMessageRepository.findPage(
        own,
        { id: idOf('bob'), isModerator: false },
        9
      ),
    }).toEqual({ own: null, sharedCount: 1, replies: 0, seenByBob: [] });
    expect((await BoardTopicRepository.findListedById(shared))?.creatorRemovedAt).toEqual(AT);
  });

  it('keeps a hidden thread starter in the page while others’ replies are under it', async () => {
    const topicId = await newTopic('dee-thread', 'ann');
    const { id: parentId } = await BoardMessageRepository.create(messageIn(topicId, 'dee'));
    await BoardMessageRepository.create(messageIn(topicId, 'dee'));
    await BoardMessageRepository.create(messageIn(topicId, 'ann', { parentId }));

    await BoardModerationRepository.removeMember(idOf('dee'), idOf('mod'), AT);

    const page = await BoardMessageRepository.findPage(topicId, null, 9);
    // Dee's message with a reply stays as a placeholder; the one without is gone.
    expect(page.map(({ id }) => id)).toEqual([parentId]);
    expect(page.map((message) => canSeeBoardMessage(message, null))).toEqual([false]);
  });

  it('shows it all again when they are let back', async () => {
    const topicId = await newTopic('cat-alone', 'cat');
    await BoardMessageRepository.create(messageIn(topicId, 'cat'));
    await BoardModerationRepository.removeMember(idOf('cat'), idOf('mod'), AT);

    await BoardModerationRepository.restoreMember(idOf('cat'));

    const listed = await BoardTopicRepository.findListedById(topicId);
    expect([listed?.replyCount, listed?.creatorRemovedAt]).toEqual([1, null]);
    expect(await BoardMessageRepository.findPage(topicId, null, 9)).toHaveLength(1);
  });
});
