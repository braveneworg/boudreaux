/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { BoardTopicPick } from '@/lib/board/board-pick';
import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: a tag or category a moderator archived leaves every read of the
// topics on a real MongoDB, and is back in each once restored. The topics
// themselves are not written. Runs only under `pnpm run test:db`.
//
// The database is shared: `TRADES` is the category no other spec stores.

const run = randomUUID().slice(0, 8);
const { seed, removeSeeded } = sampleSeeder(`__contract:${run}:`);
const AT = new Date('2026-12-26T09:00:00.000Z');
const GONE = `gone-${run}`;
const KEPT = `kept-${run}`;
const TAG: BoardTopicPick = { kind: 'tag', value: GONE };
const CATEGORY: BoardTopicPick = { kind: 'category', value: 'MERCH' };

const ids = { moderator: '', both: '', keptFirst: '', trade: '' };

const pickedIds = async (pick: BoardTopicPick): Promise<string[]> => {
  const rows = await BoardTopicRepository.findPicked({ pick, skip: 0, take: 20, search: run });
  return rows.map(({ id }) => id);
};

const searchedIds = async (search: string): Promise<string[]> => {
  const rows = await BoardTopicRepository.findRun({ newestFirst: true, skip: 0, take: 20, search });
  return rows.map(({ id }) => id);
};

const archive = (pick: BoardTopicPick): Promise<boolean> =>
  BoardArchiveRepository.archivePick(pick, ids.moderator, AT);

beforeAll(async () => {
  ids.moderator = await seed('user');
  const topic = { creatorId: ids.moderator, title: `${run} topic`, category: 'ALBUM_ART' } as const;
  const older = new Date('2026-01-01T00:00:00.000Z');
  ids.both = await seed('boardTopic', { ...topic, tags: [GONE, KEPT] });
  ids.keptFirst = await seed('boardTopic', { ...topic, tags: [KEPT], createdAt: older });
  ids.trade = await seed('boardTopic', { ...topic, tags: [], category: 'MERCH' });
});

afterEach(async () => {
  await BoardArchiveRepository.restorePick(TAG);
  await BoardArchiveRepository.restorePick(CATEGORY);
});

afterAll(async () => {
  await deleteRows('boardArchivedPick', { archivedBy: ids.moderator });
  await removeSeeded();
});

describe('an archived tag (Docker Mongo contract)', () => {
  it('is on no topic', async () => {
    await archive(TAG);

    const topic = await BoardTopicRepository.findListedById(ids.both);

    expect(topic?.tags).toEqual([KEPT]);
  });

  it('lists no topics', async () => {
    await archive(TAG);

    await expect(pickedIds(TAG)).resolves.toEqual([]);
  });

  it('finds no topic in a search', async () => {
    await archive(TAG);

    await expect(searchedIds(GONE)).resolves.toEqual([]);
  });

  it('finds no message by its topic', async () => {
    await archive(TAG);

    await expect(BoardTopicRepository.findIdsAbout(GONE)).resolves.toEqual([]);
  });

  it('takes no place among a topic’s tags', async () => {
    await archive(TAG);

    // First of both once the archived one is gone, so the newest leads.
    await expect(pickedIds({ kind: 'tag', value: KEPT })).resolves.toEqual([
      ids.both,
      ids.keptFirst,
    ]);
  });

  it('is back where it was once restored', async () => {
    await archive(TAG);
    await BoardArchiveRepository.restorePick(TAG);

    const topic = await BoardTopicRepository.findListedById(ids.both);

    expect([topic?.tags, await pickedIds(TAG)]).toEqual([[GONE, KEPT], [ids.both]]);
  });
});

describe('an archived category (Docker Mongo contract)', () => {
  it('shows its topics under General', async () => {
    await archive(CATEGORY);

    const topic = await BoardTopicRepository.findListedById(ids.trade);

    expect(topic?.category).toBe('GENERAL');
  });

  it('lists its topics with General’s, and none of its own', async () => {
    await archive(CATEGORY);

    expect([
      await pickedIds({ kind: 'category', value: 'GENERAL' }),
      await pickedIds(CATEGORY),
    ]).toEqual([[ids.trade], []]);
  });

  it('is back once restored', async () => {
    await archive(CATEGORY);
    await BoardArchiveRepository.restorePick(CATEGORY);

    expect([
      await pickedIds({ kind: 'category', value: 'GENERAL' }),
      await pickedIds(CATEGORY),
    ]).toEqual([[], [ids.trade]]);
  });
});

describe('archiving a tag or category twice (Docker Mongo contract)', () => {
  it('answers once that it did', async () => {
    const answers = await Promise.all([archive(TAG), archive(TAG)]);

    expect([...answers].sort()).toEqual([false, true]);
  });

  it('answers that one nobody archived was not restored', async () => {
    await expect(BoardArchiveRepository.restorePick(TAG)).resolves.toBe(false);
  });
});
