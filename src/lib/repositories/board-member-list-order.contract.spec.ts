/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMemberRepository } from './board-member-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { BoardVoteRepository } from './board-vote-repository';

// Contract: the admin's list of moderators and removed members keeps its
// order on a real MongoDB whatever its members write. A message, a topic and
// a vote each write their member's row (`_internal/board-member-claim.ts`),
// and the list once put the row written last first. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const REMOVED_FIRST = new Date('2026-11-01T00:00:00.000Z');
const REMOVED_LATER = new Date('2026-12-01T00:00:00.000Z');
/** When each row was last written, the newest first: the reverse of the list's order. */
const WRITTEN = [
  new Date('2026-12-20T04:00:00.000Z'),
  new Date('2026-12-20T03:00:00.000Z'),
  new Date('2026-12-20T02:00:00.000Z'),
  new Date('2026-12-20T01:00:00.000Z'),
];

const users = { removedFirst: '', removedLater: '', amy: '', zed: '' };
const scene = { topicId: '', messageId: '' };

beforeAll(async () => {
  users.removedFirst = await seed('user');
  users.removedLater = await seed('user');
  // Told apart by case alone: by code unit `Zed` comes before `amy`.
  users.amy = await seed('user', { username: `${prefix}amy` });
  users.zed = await seed('user', { username: `${prefix}Zed` });
  const [newest, newer, older, oldest] = WRITTEN;
  await seed('boardMember', { userId: users.zed, role: 'MODERATOR', updatedAt: newest });
  await seed('boardMember', { userId: users.amy, role: 'MODERATOR', updatedAt: newer });
  await seed('boardMember', {
    userId: users.removedFirst,
    removedAt: REMOVED_FIRST,
    updatedAt: older,
  });
  await seed('boardMember', {
    userId: users.removedLater,
    removedAt: REMOVED_LATER,
    updatedAt: oldest,
  });
  scene.topicId = await seed('boardTopic');
  scene.messageId = await seed('boardMessage', { topicId: scene.topicId, parentId: null });
});

afterAll(async () => {
  await deleteRows('boardVote', { userId: users.amy });
  await deleteRows('boardMessage', { authorId: users.amy });
  await deleteRows('boardTopic', { creatorId: users.amy });
  await removeSeeded();
});

/** The list, narrowed to this spec's members by name: the database holds other specs' too. */
const listedHere = async (): Promise<string[]> => {
  const nameOf = new Map(Object.entries(users).map(([name, userId]) => [userId, name]));
  const listed = await BoardMemberRepository.findModeratorsAndRemoved();
  return listed.flatMap(({ userId }) => nameOf.get(userId) ?? []);
};

describe('the list of moderators and removed members (Docker Mongo contract)', () => {
  it('puts the newer removal first, and keeps a moderator’s place when they write', async () => {
    const before = await listedHere();

    await BoardMessageRepository.create({
      topicId: scene.topicId,
      authorId: users.amy,
      parentId: null,
      bodyHtml: '<p>contract</p>',
      bodyText: 'contract',
      hasLink: false,
      status: 'APPROVED',
    });
    await BoardTopicRepository.create({
      creatorId: users.amy,
      title: `${prefix}topic`,
      description: '',
      category: 'GENERAL',
      tags: [],
      accent: 'pink',
    });
    await BoardVoteRepository.cast({
      messageId: scene.messageId,
      topicId: scene.topicId,
      userId: users.amy,
      value: 1,
    });

    const order = ['removedLater', 'removedFirst', 'amy', 'zed'];
    expect([before, await listedHere()]).toEqual([order, order]);
  });
});
