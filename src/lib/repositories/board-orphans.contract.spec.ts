/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardMessageRepository } from './board-message-repository';
import { BoardModerationRepository } from './board-moderation-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: a topic or message whose author is no longer stored is left out
// of a page on a real MongoDB, and the page is filled from the rows after it.
// The services take a short page for the last one, so a page left short would
// hide every row that follows. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = 'ab'.repeat(12);
const on = (day: number): Date => new Date(Date.UTC(2026, 0, day));
const labelsOf = (rows: Array<{ bodyText: string }>): string[] =>
  rows.map(({ bodyText }) => bodyText.slice(prefix.length));

let topicId = '';
let held = '';

beforeAll(async () => {
  const authorId = await seed('user');
  topicId = await seed('boardTopic', {
    creatorId: authorId,
    title: `${prefix}1`,
    createdAt: on(1),
  });
  for (const [day, creatorId] of [
    [2, ABSENT],
    [3, authorId],
    [4, authorId],
  ] as const) {
    await seed('boardTopic', { creatorId, title: `${prefix}${day}`, createdAt: on(day) });
  }
  for (const [day, writer] of [
    [1, authorId],
    [2, ABSENT],
    [3, authorId],
    [4, authorId],
  ] as const) {
    await seed('boardMessage', {
      topicId,
      authorId: writer,
      parentId: undefined,
      bodyText: `${prefix}${day}`,
      createdAt: on(day),
    });
  }
  held = await seed('boardMessage', { topicId, authorId: ABSENT, status: 'HELD' });
});

afterAll(removeSeeded);

describe('board pages beside a row with no stored author (Docker Mongo contract)', () => {
  it('fills a page of topics', async () => {
    const run = { newestFirst: false, skip: 0, take: 3, search: prefix };
    const titles = (await BoardTopicRepository.findRun(run)).map(({ title }) => title);

    expect(titles).toEqual([`${prefix}1`, `${prefix}3`, `${prefix}4`]);
  });

  it('fills a page of messages', async () => {
    expect(labelsOf(await BoardMessageRepository.findPage(topicId, null, 3))).toEqual([
      '4',
      '3',
      '1',
    ]);
  });

  it('fills a search', async () => {
    const { rows } = await BoardMessageRepository.search(
      { text: prefix, authorIds: [], topicIds: [] },
      3
    );

    expect(labelsOf(rows)).toEqual(['4', '3', '1']);
  });

  it('refuses to decide a message with no stored author with a code no member is shown', async () => {
    await expect(
      BoardModerationRepository.decide(held, {
        status: 'APPROVED',
        decidedAt: on(5),
        decidedBy: ABSENT,
      })
    ).rejects.toMatchObject({ name: 'DataError', code: 'UNKNOWN' });
    expect(await BoardMessageRepository.findPage(topicId, null, 9)).toHaveLength(3);
  });
});
