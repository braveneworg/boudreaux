/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { dataModel } from '@/lib/mongoose';
import { NOTHING_ARCHIVED } from '@/test-utils/board-record-fixtures';
import { deleteRows, findRowIds, insertRow } from '@/test-utils/contract-db/contract-database';
import type { SeedRow } from '@/test-utils/contract-db/documents';

import { boardTopicFilter, boardTopicMatching } from './board-topic-filter';
import { allOf } from './filter-kit';

// Contract: the board's topic filters match exactly the rows the rule says
// on a real MongoDB: which topics are listed for every way `creatorRemovedAt`
// can be stored, and what the topic search finds, the creator's username included.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
// A search term no other row holds keeps each search case to the rows seeded
// for it.
const needle = `ndl${randomUUID().slice(0, 8)}`;
const topicTitle = (name: string): string => `${prefix}${name}`;
const META_TITLE = 'meta .*(x';

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';

const findTopicNames = async (filter: object): Promise<string[]> => {
  const ids = await findRowIds('boardTopic', { title: { startsWith: prefix } });
  const rows = await dataModel('boardTopic')
    .find({ _id: { $in: ids }, ...filter }, { title: 1 })
    .lean();
  return rows.map(({ title }) => title.slice(prefix.length)).sort();
};

const seedUsers = async (): Promise<void> => {
  const users: SeedRow<'user'>[] = [
    { email: `${prefix}ann@example.com`, username: `${prefix}ann` },
    { email: `${prefix}named@example.com`, username: `${prefix}${needle.toUpperCase()}-named` },
  ];
  for (const data of users) {
    const id = await insertRow('user', data);
    userIds.set((data.username ?? '').slice(prefix.length), id);
  }
};

const seedTopics = async (): Promise<void> => {
  const base = { creatorId: idOf('ann'), description: '', accent: 'yellow' } as const;
  const named = idOf(`${needle.toUpperCase()}-named`);
  const rows: SeedRow<'boardTopic'>[] = [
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
    { ...base, title: topicTitle('zines'), category: 'ZINES_AND_PRINT' },
    { ...base, title: topicTitle(META_TITLE) },
  ];
  for (const data of rows) {
    await insertRow('boardTopic', data);
  }
};

beforeAll(async () => {
  await seedUsers();
  await seedTopics();
});

afterAll(async () => {
  await deleteRows('boardTopic', { title: { startsWith: prefix } });
  await deleteRows('user', { email: { startsWith: prefix } });
});

describe('boardTopicFilter (Docker Mongo contract)', () => {
  it('listed leaves out only a removed creator’s topic nobody else posted in', async () => {
    const listed = await findTopicNames(boardTopicFilter.listed);

    expect(listed.filter((name) => name.startsWith('removed-'))).toEqual([
      'removed-absent-0',
      'removed-null-0',
      'removed-set-2',
    ]);
  });
});

describe('boardTopicMatching (Docker Mongo contract)', () => {
  it('finds a term in the title, as a whole tag, and in the creator’s username', async () => {
    expect(await findTopicNames(await boardTopicMatching(needle, NOTHING_ARCHIVED))).toEqual(
      ['by-named', 'by-named-null', 'tagged', `title ${needle.toUpperCase()}`].sort()
    );
  });

  it('does not find a topic by the username of a creator removed from the board', async () => {
    expect(await findTopicNames(await boardTopicMatching(needle, NOTHING_ARCHIVED))).not.toContain(
      'by-named-removed'
    );
  });

  it('still finds a removed creator’s topic by its title', async () => {
    expect(
      await findTopicNames(await boardTopicMatching('by-named-rem', NOTHING_ARCHIVED))
    ).toEqual(['by-named-removed']);
  });

  it('finds a topic by part of its category’s label', async () => {
    expect(await findTopicNames(await boardTopicMatching('zin', NOTHING_ARCHIVED))).toContain(
      'zines'
    );
  });

  it('reads a term that is regular-expression syntax as text', async () => {
    expect(await findTopicNames(await boardTopicMatching('.*(x', NOTHING_ARCHIVED))).toEqual([
      META_TITLE,
    ]);
  });

  it('combines with listed inside one filter', async () => {
    expect(
      await findTopicNames(
        allOf(boardTopicFilter.listed, await boardTopicMatching('removed-set', NOTHING_ARCHIVED))
      )
    ).toEqual(['removed-set-2']);
  });
});
