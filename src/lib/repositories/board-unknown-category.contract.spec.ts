/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardCategory } from '@/lib/constants/board-categories';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardTopicRepository } from './board-topic-repository';

// Contract: a topic stored with a category this version of the board does not
// have is one of General's in every read of the topics, on a real MongoDB. A
// version with other categories stored it, and nothing rewrites it (ADR-0041).
// Runs only under `pnpm run test:db`.

const run = randomUUID().slice(0, 8);
const { seed, removeSeeded } = sampleSeeder(`__contract:${run}:`);

const ids = { unknown: '', retired: '', absent: '', general: '', art: '' };

const seedTopic = async (creatorId: string, row: object): Promise<string> =>
  seed('boardTopic', { creatorId, title: `${run} topic`, tags: [], ...row });

const PAGE = { skip: 0, take: 20 };

/** The ids of this run's topics among those read, in one order: the database is shared. */
const ownIds = (rows: Array<{ id: string }>): string[] => {
  const own = new Set(Object.values(ids));
  return rows
    .map(({ id }) => id)
    .filter((id) => own.has(id))
    .sort();
};

/** This run's topics that are General's, in the order {@link ownIds} answers. */
const generals = (): string[] => [ids.unknown, ids.retired, ids.absent, ids.general].sort();

const pickedIds = async (value: BoardCategory): Promise<string[]> =>
  ownIds(
    await BoardTopicRepository.findPicked({
      ...PAGE,
      pick: { kind: 'category', value },
      search: run,
    })
  );

beforeAll(async () => {
  const creatorId = await seed('user');
  ids.unknown = await seedTopic(creatorId, { category: 'POTTERY' });
  ids.retired = await seedTopic(creatorId, { category: 'RECORDS' });
  ids.absent = await seedTopic(creatorId, { category: undefined });
  ids.general = await seedTopic(creatorId, { category: 'GENERAL' });
  ids.art = await seedTopic(creatorId, { category: 'ALBUM_ART' });
});

afterAll(removeSeeded);

describe('a topic of a category the board does not have (Docker Mongo contract)', () => {
  it('is shown under General', async () => {
    const topic = await BoardTopicRepository.findListedById(ids.unknown);

    expect(topic?.category).toBe('GENERAL');
  });

  it('is shown under General when the board had the category before', async () => {
    const topic = await BoardTopicRepository.findListedById(ids.retired);

    expect(topic?.category).toBe('GENERAL');
  });

  it('is under General in the list of every topic too', async () => {
    const rows = await BoardTopicRepository.findRun({ ...PAGE, newestFirst: true, search: run });

    expect(rows.find(({ id }) => id === ids.unknown)?.category).toBe('GENERAL');
  });

  it('is listed with General’s topics', async () => {
    await expect(pickedIds('GENERAL')).resolves.toEqual(generals());
  });

  it('is in no other category’s list', async () => {
    await expect(pickedIds('ALBUM_ART')).resolves.toEqual([ids.art]);
  });

  it('is found with General’s by a search for the category', async () => {
    const rows = await BoardTopicRepository.findListedByIds(Object.values(ids), 'gener');

    expect(ownIds(rows)).toEqual(generals());
  });

  it('is where the message search looks for General', async () => {
    const about = await BoardTopicRepository.findIdsAbout('general');

    expect(ownIds(about.map((id) => ({ id })))).toEqual(generals());
  });
});
