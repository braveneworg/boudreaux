/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardTopicRepository } from './board-topic-repository';

// Contract: the topics with a tag or in a category, and their order, on a
// real MongoDB. Runs only under `pnpm run test:db`.

const run = randomUUID().slice(0, 8);
const { seed, removeSeeded } = sampleSeeder(`__contract:${run}:`);
// A tag and a title no other row has: the database is shared.
const TAG = `tag-${run}`;
const JANUARY = new Date('2026-01-01T00:00:00.000Z');
const MARCH = new Date('2026-03-01T00:00:00.000Z');
const nameOf = new Map<string, string>();

const seedTopic = async (name: string, row: object): Promise<void> => {
  nameOf.set(await seed('boardTopic', { title: `${run} ${name}`, ...row }), name);
};

const pickedNames = async (
  pick: BoardTopicPick,
  over: { skip?: number; take?: number; search?: string } = {}
): Promise<Array<string | undefined>> => {
  const rows = await BoardTopicRepository.findPicked({ pick, skip: 0, take: 20, ...over });
  return rows.map(({ id }) => nameOf.get(id));
};

const BY_TAG = { kind: 'tag', value: TAG } as const;
const IN_ORDER = ['first-new', 'first-old', 'second', 'third'];

beforeAll(async () => {
  const creatorId = await seed('user');
  const topic = { creatorId, category: 'ALBUM_ART', createdAt: JANUARY };
  await seedTopic('third', { ...topic, tags: ['a', 'b', TAG], createdAt: MARCH });
  await seedTopic('first-old', { ...topic, tags: [TAG, 'a'] });
  await seedTopic('second', { ...topic, tags: ['a', TAG], createdAt: MARCH });
  await seedTopic('first-new', { ...topic, tags: [TAG], createdAt: MARCH });
  await seedTopic('longer-tag', { ...topic, tags: [`${TAG}-more`] });
  await seedTopic('untagged', { ...topic, tags: undefined, category: 'INSTRUMENTS' });
  await seedTopic('unlisted', { ...topic, tags: [TAG], creatorRemovedAt: MARCH });
});

afterAll(removeSeeded);

describe('BoardTopicRepository.findPicked (Docker Mongo contract)', () => {
  it('puts the topics whose first tag it is first, and the newest first among equals', async () => {
    expect(await pickedNames(BY_TAG)).toEqual(IN_ORDER);
  });

  it('answers the same order a page at a time, and nothing past the last', async () => {
    expect([
      await pickedNames(BY_TAG, { take: 3 }),
      await pickedNames(BY_TAG, { skip: 3, take: 3 }),
      await pickedNames(BY_TAG, { skip: 4, take: 3 }),
    ]).toEqual([IN_ORDER.slice(0, 3), IN_ORDER.slice(3), []]);
  });

  it('narrows the topics with a tag to a search', async () => {
    expect(await pickedNames(BY_TAG, { search: `${run} first` })).toEqual([
      'first-new',
      'first-old',
    ]);
  });

  it('answers a category’s topics alone, the newest first', async () => {
    const art = await pickedNames({ kind: 'category', value: 'ALBUM_ART' }, { search: run });

    expect([...art.slice(0, 3)].sort()).toEqual(['first-new', 'second', 'third']);
    expect([...art.slice(3)].sort()).toEqual(['first-old', 'longer-tag']);
  });

  it('answers a tag that reads as a field path as text', async () => {
    expect(await pickedNames({ kind: 'tag', value: '$title' })).toEqual([]);
  });
});
