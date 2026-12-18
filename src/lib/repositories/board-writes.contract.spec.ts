/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';
import type { CreateBoardMessageData } from '@/lib/types/domain/board-records';

import { BoardMessageRepository, canSeeBoardMessage } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { BoardVoteRepository } from './board-vote-repository';

// Contract: the counts the board keeps on a row are right on a real MongoDB
// after every kind of write, including writes that race, and removing a
// member hides and restores exactly what it says. Runs only under
// `pnpm run test:db`.
//
// The three race cases were proved by removing the transaction from
// `BoardMessageRepository.create` and `BoardVoteRepository.cast`
// (2026-12-17): each then failed on three runs out of three. The numbers
// that make the race (five writers, 1 ms apart, twelve rounds) were tuned on
// these write paths: with no stagger, or 2 ms, nothing raced.

const prefix = `__contract:${randomUUID()}:`;
const AT = new Date('2026-12-17T09:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const newTopic = async (name: string, creator = 'ann'): Promise<string> => {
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

const RACE_ROUNDS = 12;
const RACERS = ['ann', 'bob', 'cat', 'dee', 'eve'];

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Run one write per racer, each starting 1 ms after the one before. */
const race = <T>(write: (racer: string) => Promise<T>): Promise<T[]> =>
  Promise.all(
    RACERS.map(async (racer, index) => {
      await pause(index);
      return write(racer);
    })
  );

const topicCount = async (id: string): Promise<number> =>
  (await prisma.boardTopic.findUniqueOrThrow({ where: { id }, select: { replyCount: true } }))
    .replyCount;

const messageCounts = async (
  id: string
): Promise<{ replyCount: number; upCount: number; downCount: number }> =>
  prisma.boardMessage.findUniqueOrThrow({
    where: { id },
    select: { replyCount: true, upCount: true, downCount: true },
  });

beforeAll(async () => {
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const name of ['ann', 'bob', 'cat', 'dee', 'eve', 'mod']) {
    const { id } = await prisma.user.create({
      data: { email: `${prefix}${name}@example.com`, username: `${prefix}${name}` },
      select: { id: true },
    });
    userIds.set(name, id);
  }
});

afterAll(async () => {
  const mine = { in: [...userIds.values()] };
  await prisma.boardVote.deleteMany({ where: { userId: mine } });
  await prisma.boardMessage.deleteMany({ where: { authorId: mine } });
  await prisma.boardTopic.deleteMany({ where: { creatorId: mine } });
  await prisma.boardMember.deleteMany({ where: { userId: mine } });
  await prisma.user.deleteMany({ where: { id: mine } });
  await prisma.$disconnect();
});

describe('message counts (Docker Mongo contract)', () => {
  it('counts every message when five members post in one topic at once', async () => {
    const counts: number[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const topicId = await newTopic(`race-${round}`);
      await race((author) => BoardMessageRepository.create(messageIn(topicId, author)));
      counts.push(await topicCount(topicId));
    }

    expect(counts).toEqual(Array.from({ length: RACE_ROUNDS }, () => RACERS.length));
  });

  it('counts a reply on its topic and on the message it is under', async () => {
    const topicId = await newTopic('reply');
    const { id: parentId } = await BoardMessageRepository.create(messageIn(topicId, 'ann'));

    await BoardMessageRepository.create(messageIn(topicId, 'bob', { parentId }));

    expect(await topicCount(topicId)).toBe(2);
    expect((await messageCounts(parentId)).replyCount).toBe(1);
  });

  it('counts a held message only once a moderator approves it', async () => {
    const topicId = await newTopic('held');
    const held = await BoardMessageRepository.create(
      messageIn(topicId, 'ann', { status: 'HELD', hasLink: true })
    );
    const before = await topicCount(topicId);

    const decided = await BoardModerationRepository.decide(held.id, {
      status: 'APPROVED',
      decidedBy: idOf('mod'),
      decidedAt: AT,
    });

    expect([before, await topicCount(topicId), decided?.status]).toEqual([0, 1, 'APPROVED']);
  });

  it('answers null to the second of two decisions on one message', async () => {
    const topicId = await newTopic('decided');
    const held = await BoardMessageRepository.create(messageIn(topicId, 'ann', { status: 'HELD' }));
    const remove = { status: 'REMOVED', decidedBy: idOf('mod'), decidedAt: AT } as const;

    const first = await BoardModerationRepository.decide(held.id, remove);
    const second = await BoardModerationRepository.decide(held.id, {
      ...remove,
      status: 'APPROVED',
    });

    expect([first?.status, second, await topicCount(topicId)]).toEqual(['REMOVED', null, 0]);
  });
});

describe('votes (Docker Mongo contract)', () => {
  const cast = (messageId: string, topicId: string, voter: string, value: 1 | -1) =>
    BoardVoteRepository.cast({ messageId, topicId, userId: idOf(voter), value });

  it('stores a vote, takes the same one back, and switches the other', async () => {
    const topicId = await newTopic('votes');
    const { id } = await BoardMessageRepository.create(messageIn(topicId, 'ann'));

    const outcomes = [
      await cast(id, topicId, 'bob', 1),
      await cast(id, topicId, 'bob', 1),
      await cast(id, topicId, 'bob', -1),
      await cast(id, topicId, 'bob', 1),
      await cast(id, topicId, 'cat', -1),
    ];

    expect(outcomes).toEqual([
      { upCount: 1, downCount: 0, myVote: 1 },
      { upCount: 0, downCount: 0, myVote: 0 },
      { upCount: 0, downCount: 1, myVote: -1 },
      { upCount: 1, downCount: 0, myVote: 1 },
      { upCount: 1, downCount: 1, myVote: -1 },
    ]);
  });

  it('counts every vote when five members vote on one message at once', async () => {
    const topicId = await newTopic('vote-race');
    const counts: number[] = [];
    for (let round = 0; round < RACE_ROUNDS; round++) {
      const { id } = await BoardMessageRepository.create(messageIn(topicId, 'mod'));
      await race((voter) => cast(id, topicId, voter, 1));
      counts.push((await messageCounts(id)).upCount);
    }

    expect(counts).toEqual(Array.from({ length: RACE_ROUNDS }, () => RACERS.length));
  });

  it('reads back one member’s votes on the named messages', async () => {
    const topicId = await newTopic('my-votes');
    const { id } = await BoardMessageRepository.create(messageIn(topicId, 'ann'));
    await cast(id, topicId, 'eve', -1);

    expect(await BoardVoteRepository.findByUser(idOf('eve'), [id])).toEqual([
      { messageId: id, value: -1 },
    ]);
  });

  it('holds one vote at most when a member’s click arrives twice at once', async () => {
    const topicId = await newTopic('double-click');
    const { id } = await BoardMessageRepository.create(messageIn(topicId, 'ann'));

    await Promise.all([cast(id, topicId, 'bob', 1), cast(id, topicId, 'bob', 1)]);

    const stored = await prisma.boardVote.count({ where: { messageId: id } });
    // The two clicks ran in turn: a vote, then that vote taken back.
    expect([stored, (await messageCounts(id)).upCount]).toEqual([0, 0]);
  });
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
      replies: (await messageCounts(parentId)).replyCount,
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
