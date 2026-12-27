/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { BoardMemberRepository } from './board-member-repository';
import { BoardMessageRepository } from './board-message-repository';
import { BoardTopicRepository } from './board-topic-repository';

// Contract: on a real MongoDB the board's message search finds a public
// message by its words, by its author's username, and by the title, the tag
// or the category of its topic; counts each once; and lists the ones found by
// their own words or author before the ones found by their topic alone. Runs
// only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
// A term nothing else in the shared database holds, so the count is this file's.
const TERM = `kx${randomUUID().slice(0, 8)}`;
const HIDDEN_AT = new Date('2026-12-02T00:00:00.000Z');

const userIds = new Map<string, string>();
const idOf = (name: string): string => userIds.get(name) ?? '';
const topicIds = new Map<string, string>();
const topicOf = (name: string): string => topicIds.get(name) ?? '';

const labelOf = ({ bodyText }: { bodyText: string }): string =>
  bodyText.slice(prefix.length).split(' ')[0] ?? '';

/** A minute of 2026-12-01 for each message, so the order is the one written here. */
const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 1, 10, minute));

interface SeededMessage {
  label: string;
  topic: string;
  author: string;
  minute: number;
  /** Whether its words hold the term. */
  saysTerm?: boolean;
  status?: 'HELD' | 'APPROVED';
  hiddenAt?: Date;
}

const MESSAGES: SeededMessage[] = [
  { label: 'none', topic: 'plain', author: 'bob', minute: 1 },
  { label: 'held', topic: 'titled', author: 'ann', minute: 2, status: 'HELD' },
  { label: 'both', topic: 'titled', author: 'ann', minute: 3, saysTerm: true },
  { label: 'author', topic: 'plain', author: 'fan', minute: 4 },
  { label: 'words', topic: 'plain', author: 'ann', minute: 5, saysTerm: true },
  {
    label: 'hidden',
    topic: 'plain',
    author: 'ann',
    minute: 6,
    saysTerm: true,
    hiddenAt: HIDDEN_AT,
  },
  { label: 'tag', topic: 'tagged', author: 'bob', minute: 8 },
  { label: 'title', topic: 'titled', author: 'bob', minute: 9 },
];

const search = (take: number): ReturnType<typeof BoardMessageRepository.search> =>
  BoardMessageRepository.search(
    { text: TERM, authorIds: [idOf('fan')], topicIds: [topicOf('titled'), topicOf('tagged')] },
    take
  );

// Every row is seeded here: the tests run shuffled and only read.
beforeAll(async () => {
  for (const [name, username] of [
    ['ann', 'ann'],
    ['bob', 'bob'],
    ['fan', `${TERM}fan`],
  ]) {
    const id = await insertRow('user', {
      email: `${prefix}${name}@example.com`,
      username: `${prefix}${username}`,
    });
    userIds.set(name, id);
  }
  const topics = [
    { name: 'titled', title: `${prefix}tapes of ${TERM.toUpperCase()}`, tags: [] },
    { name: 'tagged', title: `${prefix}tagged`, tags: [TERM] },
    { name: 'plain', title: `${prefix}plain`, tags: [] },
    { name: 'zines', title: `${prefix}zines`, tags: [], category: 'ZINES_AND_PRINT' as const },
  ];
  for (const { name, ...topic } of topics) {
    const id = await insertRow('boardTopic', {
      creatorId: idOf('ann'),
      description: '',
      accent: 'yellow',
      ...topic,
    });
    topicIds.set(name, id);
  }
  for (const { label, topic, author, minute, saysTerm, status, hiddenAt } of MESSAGES) {
    await insertRow('boardMessage', {
      topicId: topicOf(topic),
      authorId: idOf(author),
      bodyHtml: '<p>contract</p>',
      bodyText: `${prefix}${label} ${saysTerm ? `a ${TERM.toUpperCase()} flexi` : 'nothing'}`,
      createdAt: at(minute),
      ...(status ? { status } : {}),
      ...(hiddenAt ? { hiddenAt } : {}),
    });
  }
});

afterAll(async () => {
  const mine = [...userIds.values()];
  await deleteRows('boardMessage', { authorId: mine });
  await deleteRows('boardTopic', { creatorId: mine });
  await deleteRows('user', { id: mine });
});

describe('the board’s message search (Docker Mongo contract)', () => {
  it('counts every public match once, and lists words and author before topic', async () => {
    const { total, rows } = await search(30);

    expect(total).toBe(5);
    expect(rows.map(labelOf)).toEqual(['words', 'author', 'both', 'title', 'tag']);
  });

  it('names each message’s topic', async () => {
    const { rows } = await search(30);

    expect(rows.map(({ topic }) => topic.title.slice(prefix.length))).toEqual([
      'plain',
      'plain',
      `tapes of ${TERM.toUpperCase()}`,
      `tapes of ${TERM.toUpperCase()}`,
      'tagged',
    ]);
  });

  it('counts them all when it lists only the first', async () => {
    const { total, rows } = await search(2);

    expect(total).toBe(5);
    expect(rows.map(labelOf)).toEqual(['words', 'author']);
  });

  it('fills a short list of words and authors with the newest found by topic', async () => {
    const { rows } = await search(4);

    expect(rows.map(labelOf)).toEqual(['words', 'author', 'both', 'title']);
  });

  it('finds the topics a term is about by title and by tag, whatever the case', async () => {
    const found = await BoardTopicRepository.findIdsAbout(TERM);

    expect(found.toSorted()).toEqual([topicOf('titled'), topicOf('tagged')].toSorted());
  });

  it('finds the topics of a category by its label', async () => {
    const found = await BoardTopicRepository.findIdsAbout('zine');

    expect(found).toContain(topicOf('zines'));
    expect(found).not.toContain(topicOf('plain'));
  });

  it('finds the members whose username holds a term, whatever the case', async () => {
    const found = await BoardMemberRepository.findAuthorsByUsernameContaining(TERM.toUpperCase());

    expect(found.map(({ id }) => id)).toEqual([idOf('fan')]);
  });

  it('finds one member’s public messages, newest first, and counts them', async () => {
    const { total, rows } = await BoardMessageRepository.search({ authorId: idOf('ann') }, 1);

    expect(total).toBe(2);
    expect(rows.map(labelOf)).toEqual(['words']);
  });
});
