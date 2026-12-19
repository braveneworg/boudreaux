/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';

import { boardTopicMatching, boardTopicWhere } from './board-where';

import type { Prisma } from '@prisma/client';

// Contract: the board's topic fragments match exactly the rows the rule says
// on a real MongoDB: which topics are listed for every way `creatorRemovedAt`
// can be stored, and what the topic search finds, relation filter included.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
// A search term no other row holds keeps each search case to the rows seeded
// for it.
const needle = `ndl${randomUUID().slice(0, 8)}`;
const topicTitle = (name: string): string => `${prefix}${name}`;
const META_TITLE = 'meta .*(x';

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const findTopicNames = async (where: Prisma.BoardTopicWhereInput): Promise<string[]> => {
  const rows = await prisma.boardTopic.findMany({
    where: { title: { startsWith: prefix }, AND: [where] },
    select: { title: true },
  });
  return rows.map(({ title }) => title.slice(prefix.length)).sort();
};

const seedUsers = async (): Promise<void> => {
  const users: Prisma.UserCreateInput[] = [
    { email: `${prefix}ann@example.com`, username: `${prefix}ann` },
    { email: `${prefix}named@example.com`, username: `${prefix}${needle.toUpperCase()}-named` },
  ];
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const data of users) {
    const { id } = await prisma.user.create({ data, select: { id: true } });
    userIds.set((data.username ?? '').slice(prefix.length), id);
  }
};

const seedTopics = async (): Promise<void> => {
  const base = { creatorId: idOf('ann'), description: '', accent: 'yellow' } as const;
  const named = idOf(`${needle.toUpperCase()}-named`);
  const rows: Prisma.BoardTopicUncheckedCreateInput[] = [
    { ...base, title: topicTitle('removed-absent-0') },
    { ...base, title: topicTitle('removed-null-0'), creatorRemovedAt: null },
    { ...base, title: topicTitle('removed-set-0'), creatorRemovedAt: new Date() },
    { ...base, title: topicTitle('removed-set-2'), creatorRemovedAt: new Date(), replyCount: 2 },
    { ...base, title: topicTitle(`title ${needle.toUpperCase()}`) },
    { ...base, title: topicTitle('tagged'), tags: [needle, 'other'] },
    { ...base, title: topicTitle('tagged-longer'), tags: [`${needle}-more`] },
    { ...base, title: topicTitle('by-named'), creatorId: named },
    { ...base, title: topicTitle('by-named-null'), creatorId: named, creatorRemovedAt: null },
    {
      ...base,
      title: topicTitle('by-named-removed'),
      creatorId: named,
      creatorRemovedAt: new Date(),
      replyCount: 1,
    },
    { ...base, title: topicTitle('zines'), category: 'ZINES' },
    { ...base, title: topicTitle(META_TITLE) },
  ];
  for (const data of rows) {
    await prisma.boardTopic.create({ data });
  }
};

beforeAll(async () => {
  await seedUsers();
  await seedTopics();
});

afterAll(async () => {
  await prisma.boardTopic.deleteMany({ where: { title: { startsWith: prefix } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('boardTopicWhere (Docker Mongo contract)', () => {
  it('listed leaves out only a removed creator’s topic nobody else posted in', async () => {
    const listed = await findTopicNames(boardTopicWhere.listed);

    expect(listed.filter((name) => name.startsWith('removed-'))).toEqual([
      'removed-absent-0',
      'removed-null-0',
      'removed-set-2',
    ]);
  });
});

describe('boardTopicMatching (Docker Mongo contract)', () => {
  it('finds a term in the title, as a whole tag, and in the creator’s username', async () => {
    expect(await findTopicNames(boardTopicMatching(needle))).toEqual(
      ['by-named', 'by-named-null', 'tagged', `title ${needle.toUpperCase()}`].sort()
    );
  });

  it('does not find a topic by the username of a creator removed from the board', async () => {
    expect(await findTopicNames(boardTopicMatching(needle))).not.toContain('by-named-removed');
  });

  it('still finds a removed creator’s topic by its title', async () => {
    expect(await findTopicNames(boardTopicMatching('by-named-rem'))).toEqual(['by-named-removed']);
  });

  it('finds a topic by part of its category’s label', async () => {
    expect(await findTopicNames(boardTopicMatching('zin'))).toContain('zines');
  });

  it('reads a term that is regular-expression syntax as text', async () => {
    expect(await findTopicNames(boardTopicMatching('.*(x'))).toEqual([META_TITLE]);
  });

  it('combines with listed inside one where', async () => {
    expect(
      await findTopicNames({ AND: [boardTopicWhere.listed, boardTopicMatching('removed-set')] })
    ).toEqual(['removed-set-2']);
  });
});
