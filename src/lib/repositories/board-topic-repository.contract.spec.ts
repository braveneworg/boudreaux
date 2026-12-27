/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { CreateBoardTopicData } from '@/lib/types/domain/board-records';
import { countRows, deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardTopicRepository } from './board-topic-repository';

// Contract: a stored topic and the lists of them on a real MongoDB. The order
// of a run and what a search finds are in `board-reads.contract.spec.ts` and
// `_internal/board-topic-filter.contract.spec.ts`. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');
const LATER = new Date('2026-02-01T00:00:00.000Z');

const CREATOR = { username: `${prefix}ann`, email: `${prefix}ann@example.com` };
let creatorId = '';
let starterId = '';
const ids = { first: '', second: '', third: '', unlisted: '' };

/** The title of a topic the runs below read; one a case creates has another. */
const titled = (name: string): string => `${prefix}run:${name}`;

const topicBy = (creator: string, name: string): CreateBoardTopicData => ({
  creatorId: creator,
  title: `${prefix}${name}`,
  description: 'About it',
  category: 'ZINES_AND_PRINT',
  tags: ['one', 'two'],
  accent: 'yellow',
});

const run = (over: { skip?: number; take?: number }) =>
  BoardTopicRepository.findRun({
    newestFirst: false,
    skip: 0,
    take: 9,
    search: `${prefix}run:`,
    ...over,
  });

const idsOf = (rows: Array<{ id: string }>): string[] => rows.map(({ id }) => id);

beforeAll(async () => {
  creatorId = await seed('user', CREATOR);
  starterId = await seed('user');
  ids.first = await seed('boardTopic', {
    creatorId,
    title: titled('first'),
    tags: undefined,
    createdAt: AT,
  });
  ids.second = await seed('boardTopic', { creatorId, title: titled('second'), createdAt: LATER });
  ids.third = await seed('boardTopic', {
    creatorId,
    title: titled('third'),
    createdAt: new Date('2026-03-01'),
  });
  ids.unlisted = await seed('boardTopic', {
    creatorId,
    title: titled('unlisted'),
    creatorRemovedAt: AT,
    createdAt: AT,
  });
});

afterAll(async () => {
  await deleteRows('boardTopic', { creatorId: [starterId, ABSENT] });
  // A stored topic leaves its creator the member row it claimed.
  await deleteRows('boardMember', { userId: [starterId, ABSENT] });
  await removeSeeded();
});

describe('BoardTopicRepository (Docker Mongo contract)', () => {
  it('stores a topic, and answers it with its creator as the next read does', async () => {
    const data = topicBy(starterId, 'new');

    const created = await BoardTopicRepository.create(data);

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      ...data,
      replyCount: 0,
      creatorRemovedAt: null,
      archivedAt: null,
      archivedBy: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      creator: {
        id: starterId,
        username: expect.stringContaining(prefix),
        email: expect.stringContaining(prefix),
      },
    });
    expect(await BoardTopicRepository.findListedById(created.id)).toEqual(created);
  });

  it('rejects a topic whose creator is not stored', async () => {
    await expect(BoardTopicRepository.create(topicBy(ABSENT, 'nobody'))).rejects.toMatchObject({
      name: 'DataError',
    });
    // The member row its transaction made for the creator went with it.
    expect(await countRows('boardMember', { userId: ABSENT })).toBe(0);
  });

  it('answers a topic’s absent tags as an empty list', async () => {
    expect(await BoardTopicRepository.findListedById(ids.first)).toMatchObject({
      tags: [],
      creator: { id: creatorId, ...CREATOR },
    });
  });

  it('answers null for a topic the list does not show, and for none', async () => {
    expect([
      await BoardTopicRepository.findListedById(ids.unlisted),
      await BoardTopicRepository.findListedById(ABSENT),
    ]).toEqual([null, null]);
  });

  it('reads a run a page at a time, leaving out what the list does not show', async () => {
    expect([
      idsOf(await run({})),
      idsOf(await run({ skip: 1, take: 1 })),
      await run({ take: 0 }),
    ]).toEqual([[ids.first, ids.second, ids.third], [ids.second], []]);
  });

  it('answers the named topics the list shows, and none for none named', async () => {
    const found = await BoardTopicRepository.findListedByIds([ids.third, ids.unlisted, ABSENT]);

    expect(idsOf(found)).toEqual([ids.third]);
    expect(await BoardTopicRepository.findListedByIds([])).toEqual([]);
  });

  it('counts a member’s topics since a moment, the moment itself included', async () => {
    expect([
      await BoardTopicRepository.countByCreatorSince(creatorId, LATER),
      await BoardTopicRepository.countByCreatorSince(ABSENT, LATER),
    ]).toEqual([2, 0]);
  });

  it('counts every topic, the unlisted ones too', async () => {
    expect(await BoardTopicRepository.count()).toBeGreaterThanOrEqual(
      await countRows('boardTopic', { creatorId })
    );
  });
});
