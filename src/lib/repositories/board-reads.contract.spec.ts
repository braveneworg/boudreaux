/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';
import type { BoardMessageCursor } from '@/lib/types/domain/board';

import { BoardMemberRepository } from './board-member-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';
import { BoardVoteRepository } from './board-vote-repository';

// Contract: the board's reads return the right rows in the right order on a
// real MongoDB: a page never repeats or drops a message written in the same
// instant as another, the grouped counts group, and a member's row is found
// however its optional fields are stored. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const SAME_INSTANT = new Date('2026-12-01T10:00:00.000Z');
const EARLIER = new Date('2026-11-30T10:00:00.000Z');
const WINDOW_START = new Date('2026-12-01T00:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';
const topicIds = new Map<string, string>();
const topicOf = (name: string): string => topicIds.get(name) ?? '';

const textOf = (label: string): string => `${prefix}${label}`;
const labelOf = ({ bodyText }: { bodyText: string }): string => bodyText.slice(prefix.length);

const seedMessage = async (
  topic: string,
  author: string,
  label: string,
  createdAt: Date
): Promise<void> => {
  await prisma.boardMessage.create({
    data: {
      topicId: topicOf(topic),
      authorId: idOf(author),
      bodyHtml: '<p>contract</p>',
      bodyText: textOf(label),
      createdAt,
    },
  });
};

beforeAll(async () => {
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const name of ['ann', 'bob', 'cat']) {
    const { id } = await prisma.user.create({
      data: { email: `${prefix}${name}@example.com`, username: `${prefix}${name}` },
      select: { id: true },
    });
    userIds.set(name, id);
  }
  for (const name of ['paged', 'quiet', 'older']) {
    const { id } = await prisma.boardTopic.create({
      data: {
        creatorId: idOf('ann'),
        title: `${prefix}${name}`,
        description: '',
        accent: 'yellow',
        createdAt: name === 'older' ? EARLIER : SAME_INSTANT,
      },
    });
    topicIds.set(name, id);
  }
  // Five thread starters in one instant, then an earlier one by someone else.
  for (const label of ['m1', 'm2', 'm3', 'm4', 'm5']) {
    await seedMessage('paged', label === 'm3' ? 'bob' : 'cat', label, SAME_INSTANT);
  }
  await seedMessage('paged', 'ann', 'm0', EARLIER);
  await seedMessage('quiet', 'ann', 'q1', SAME_INSTANT);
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

describe('message pages (Docker Mongo contract)', () => {
  it('walks every message once, newest first, across pages that split an instant', async () => {
    const seen: string[] = [];
    let before: BoardMessageCursor | undefined;
    for (let page = 0; page < 4; page++) {
      const rows = await BoardMessageRepository.findPage(topicOf('paged'), null, 2, before);
      seen.push(...rows.map(labelOf));
      const last = rows.at(-1);
      before = last ? { at: last.createdAt.toISOString(), id: last.id } : before;
    }

    // Ids rise in the order written, so within the instant the last written is first.
    expect(seen).toEqual(['m5', 'm4', 'm3', 'm2', 'm1', 'm0']);
  });

  it('lists who wrote in a topic, the earliest to post first, the id breaking a tie', async () => {
    // Bob and Cat both first posted in the same instant; Bob's id is the smaller.
    expect(await BoardMessageRepository.findParticipantIds(topicOf('paged'))).toEqual([
      idOf('ann'),
      idOf('bob'),
      idOf('cat'),
    ]);
  });

  it('finds public messages by their text, with the title of their topic', async () => {
    const found = await BoardMessageRepository.search({ text: textOf('q1').toUpperCase() }, 5);

    expect(found.map(({ bodyText, topic }) => [labelOf({ bodyText }), topic.title])).toEqual([
      ['q1', `${prefix}quiet`],
    ]);
  });
});

describe('activity counts (Docker Mongo contract)', () => {
  it('counts the public messages written in each topic since a moment', async () => {
    const activity = await BoardMessageRepository.countPublicByTopicSince(WINDOW_START);
    const mine = new Map(activity.map(({ topicId, count }) => [topicId, count]));

    expect([
      mine.get(topicOf('paged')),
      mine.get(topicOf('quiet')),
      mine.get(topicOf('older')),
    ]).toEqual([5, 1, undefined]);
  });

  it('counts the votes cast in each topic since a moment', async () => {
    const message = await prisma.boardMessage.findFirstOrThrow({
      where: { bodyText: textOf('q1') },
      select: { id: true },
    });
    const vote = { messageId: message.id, topicId: topicOf('quiet'), value: 1 } as const;
    await BoardVoteRepository.cast({ ...vote, userId: idOf('bob') });
    await BoardVoteRepository.cast({ ...vote, userId: idOf('cat') });

    const activity = await BoardVoteRepository.countByTopicSince(WINDOW_START);

    expect(activity.find(({ topicId }) => topicId === topicOf('quiet'))?.count).toBe(2);
  });
});

describe('topic runs (Docker Mongo contract)', () => {
  const titles = (rows: Array<{ title: string }>): string[] =>
    rows.map(({ title }) => title.slice(prefix.length));

  it('reads a searched run in date order either way, the id breaking a tie', async () => {
    const run = { skip: 0, take: 9, search: prefix };

    expect([
      titles(await BoardTopicRepository.findRun({ ...run, newestFirst: true })),
      titles(await BoardTopicRepository.findRun({ ...run, newestFirst: false })),
    ]).toEqual([
      ['quiet', 'paged', 'older'],
      ['older', 'paged', 'quiet'],
    ]);
  });

  it('leaves out the topics already placed, and reads them by id', async () => {
    const excludeIds = [topicOf('paged')];
    const rest = await BoardTopicRepository.findRun({
      newestFirst: true,
      skip: 0,
      take: 9,
      search: prefix,
      excludeIds,
    });

    expect(titles(rest)).toEqual(['quiet', 'older']);
    expect(titles(await BoardTopicRepository.findListedByIds(excludeIds, prefix))).toEqual([
      'paged',
    ]);
  });
});

describe('member rows (Docker Mongo contract)', () => {
  it('writes a member’s row once and updates it after', async () => {
    await BoardMemberRepository.markAnnouncementsRead(idOf('ann'), EARLIER);
    await BoardMemberRepository.markAnnouncementsRead(idOf('ann'), SAME_INSTANT);
    await BoardMemberRepository.setRole(idOf('ann'), 'MODERATOR');

    expect(await BoardMemberRepository.findByUserId(idOf('ann'))).toMatchObject({
      role: 'MODERATOR',
      announcementsReadAt: SAME_INSTANT,
      removedAt: null,
    });
  });

  it('lists a moderator and a removed member, and not a plain one', async () => {
    // Each row is written here: the cases run in a shuffled order.
    await BoardMemberRepository.setRole(idOf('ann'), 'MODERATOR');
    await prisma.boardMember.create({ data: { userId: idOf('bob'), removedAt: SAME_INSTANT } });
    await BoardMemberRepository.markAnnouncementsRead(idOf('cat'), SAME_INSTANT);

    const listed = await BoardMemberRepository.findModeratorsAndRemoved();
    const mine = listed.filter(({ userId }) => [...userIds.values()].includes(userId));

    expect(mine.map(({ user }) => user.username).sort()).toEqual([`${prefix}ann`, `${prefix}bob`]);
  });

  it('reads what a row shows of the named users', async () => {
    const authors = await BoardMemberRepository.findAuthorsByIds([idOf('cat')]);

    expect(authors).toEqual([
      { id: idOf('cat'), username: `${prefix}cat`, email: `${prefix}cat@example.com` },
    ]);
  });
});
