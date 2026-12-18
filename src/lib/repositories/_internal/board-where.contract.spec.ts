/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';
import type { BoardMessageReader } from '@/lib/types/domain/board';

import {
  boardMessageWhere,
  boardMessagesVisibleTo,
  boardTopicMatching,
  boardTopicWhere,
  canSeeBoardMessage,
} from './board-where';

import type { Prisma } from '@prisma/client';

// Contract: the board fragments match exactly the rows the rule says on a
// real MongoDB, for every state a message can be in and every way its
// `hiddenAt` can be stored, and `canSeeBoardMessage` agrees with
// `boardMessagesVisibleTo` for every kind of reader. Runs only under
// `pnpm run test:db`.

type Status = 'HELD' | 'APPROVED' | 'REMOVED';
type Stored = 'absent' | 'null' | 'set';
type Author = 'ann' | 'bob';

const STATUSES: Status[] = ['HELD', 'APPROVED', 'REMOVED'];
const STORED: Stored[] = ['absent', 'null', 'set'];
const AUTHORS: Author[] = ['ann', 'bob'];

const dateFor = (stored: Stored): Date | null | undefined =>
  stored === 'set' ? new Date('2026-12-01T00:00:00.000Z') : stored === 'null' ? null : undefined;

const prefix = `__contract:${randomUUID()}:`;
const bodyOf = (status: Status, hidden: Stored, author: Author): string =>
  `${prefix}${status}:hidden=${hidden}:by=${author}`;

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const expectBodies = (
  predicate: (status: Status, hidden: Stored, author: Author) => boolean
): string[] =>
  STATUSES.flatMap((status) =>
    STORED.flatMap((hidden) =>
      AUTHORS.filter((author) => predicate(status, hidden, author)).map((author) =>
        bodyOf(status, hidden, author)
      )
    )
  ).sort();

const messageScope = (): Prisma.BoardMessageWhereInput => ({ bodyText: { startsWith: prefix } });

const findBodies = async (where: Prisma.BoardMessageWhereInput): Promise<string[]> => {
  const rows = await prisma.boardMessage.findMany({
    where: { ...messageScope(), AND: [where] },
    select: { bodyText: true },
  });
  return rows.map(({ bodyText }) => bodyText).sort();
};

const isPublic = (status: Status, hidden: Stored): boolean =>
  status === 'APPROVED' && hidden !== 'set';

// The topic rows. Their titles carry the prefix and a name; a search term no
// other row holds keeps each search case to the rows seeded for it.
const needle = `ndl${randomUUID().slice(0, 8)}`;
const topicTitle = (name: string): string => `${prefix}${name}`;
const META_TITLE = 'meta .*(x';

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
    { email: `${prefix}bob@example.com`, username: `${prefix}bob` },
    { email: `${prefix}mod@example.com`, username: `${prefix}mod` },
    { email: `${prefix}named@example.com`, username: `${prefix}${needle.toUpperCase()}-named` },
  ];
  // Serial creates: concurrent first writes race the read-back on a fresh collection.
  for (const data of users) {
    const { id } = await prisma.user.create({ data, select: { id: true } });
    userIds.set((data.username ?? '').slice(prefix.length), id);
  }
};

const seedTopics = async (): Promise<string> => {
  const base = { creatorId: idOf('ann'), description: '', accent: 'yellow' } as const;
  const rows: Prisma.BoardTopicUncheckedCreateInput[] = [
    { ...base, title: topicTitle('messages') },
    { ...base, title: topicTitle('removed-absent-0') },
    { ...base, title: topicTitle('removed-null-0'), creatorRemovedAt: null },
    { ...base, title: topicTitle('removed-set-0'), creatorRemovedAt: new Date() },
    { ...base, title: topicTitle('removed-set-2'), creatorRemovedAt: new Date(), replyCount: 2 },
    { ...base, title: topicTitle(`title ${needle.toUpperCase()}`) },
    { ...base, title: topicTitle('tagged'), tags: [needle, 'other'] },
    { ...base, title: topicTitle('tagged-longer'), tags: [`${needle}-more`] },
    { ...base, title: topicTitle('by-named'), creatorId: idOf(`${needle.toUpperCase()}-named`) },
    { ...base, title: topicTitle('zines'), category: 'ZINES' },
    { ...base, title: topicTitle(META_TITLE) },
  ];
  for (const data of rows) {
    await prisma.boardTopic.create({ data });
  }

  const { id } = await prisma.boardTopic.findFirstOrThrow({
    where: { title: topicTitle('messages') },
    select: { id: true },
  });
  return id;
};

beforeAll(async () => {
  await seedUsers();
  const topicId = await seedTopics();
  // One message per state, per storage of `hiddenAt`, per author. An omitted
  // field is genuinely absent from the document.
  for (const status of STATUSES) {
    for (const hidden of STORED) {
      for (const author of AUTHORS) {
        await prisma.boardMessage.create({
          data: {
            topicId,
            authorId: idOf(author),
            bodyHtml: '<p>contract</p>',
            bodyText: bodyOf(status, hidden, author),
            status,
            hiddenAt: dateFor(hidden),
          },
        });
      }
    }
  }
});

afterAll(async () => {
  await prisma.boardMessage.deleteMany({ where: messageScope() });
  await prisma.boardTopic.deleteMany({ where: { title: { startsWith: prefix } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.$disconnect();
});

describe('boardMessageWhere (Docker Mongo contract)', () => {
  it('seeds one message per state, storage and author', async () => {
    expect(await findBodies({})).toEqual(expectBodies(() => true));
  });

  it('public matches an approved message whose hiddenAt is null or absent', async () => {
    expect(await findBodies(boardMessageWhere.public)).toEqual(expectBodies(isPublic));
  });

  it('held matches a held message whose hiddenAt is null or absent', async () => {
    expect(await findBodies(boardMessageWhere.held)).toEqual(
      expectBodies((status, hidden) => status === 'HELD' && hidden !== 'set')
    );
  });
});

describe('boardMessagesVisibleTo (Docker Mongo contract)', () => {
  const readers = (): Array<[string, BoardMessageReader | null]> => [
    ['a guest', null],
    ['a member', { id: idOf('ann'), isModerator: false }],
    ['a moderator with no messages', { id: idOf('mod'), isModerator: true }],
    ['a moderator with messages', { id: idOf('ann'), isModerator: true }],
  ];

  it('shows a guest the public messages alone', async () => {
    expect(await findBodies(boardMessagesVisibleTo(null))).toEqual(expectBodies(isPublic));
  });

  it('shows a member the public messages and their own held and removed ones', async () => {
    expect(
      await findBodies(boardMessagesVisibleTo({ id: idOf('ann'), isModerator: false }))
    ).toEqual(
      expectBodies(
        (status, hidden, author) =>
          isPublic(status, hidden) ||
          (author === 'ann' && hidden !== 'set' && status !== 'APPROVED')
      )
    );
  });

  it('shows a moderator every held message, and no one else’s removed one', async () => {
    expect(
      await findBodies(boardMessagesVisibleTo({ id: idOf('mod'), isModerator: true }))
    ).toEqual(
      expectBodies(
        (status, hidden) => isPublic(status, hidden) || (status === 'HELD' && hidden !== 'set')
      )
    );
  });

  it('canSeeBoardMessage agrees with the fragment for every reader and row', async () => {
    const rows = await prisma.boardMessage.findMany({
      where: messageScope(),
      select: { bodyText: true, authorId: true, status: true, hiddenAt: true },
    });

    const fromPredicate = readers().map(([, viewer]) =>
      rows
        .filter((row) => canSeeBoardMessage(row, viewer))
        .map(({ bodyText }) => bodyText)
        .sort()
    );
    const fromFragment = await Promise.all(
      readers().map(([, viewer]) => findBodies(boardMessagesVisibleTo(viewer)))
    );

    expect(fromPredicate).toEqual(fromFragment);
  });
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
      ['by-named', 'tagged', `title ${needle.toUpperCase()}`].sort()
    );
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
