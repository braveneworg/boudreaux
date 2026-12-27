/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { BoardArchiveRepository } from './board-archive-repository';
import { BoardArchiveSearchRepository } from './board-archive-search-repository';
import { BoardDeletionRepository } from './board-deletion-repository';

// Contract: the archive page finds what a moderator archived on a real
// MongoDB, by title, words or username, and nothing that is on the board.
// Runs only under `pnpm run test:db`.

const run = randomUUID().slice(0, 8);
const { seed, removeSeeded } = sampleSeeder(`__contract:${run}:`);
const at = (day: number): Date => new Date(Date.UTC(2026, 10, day));
/** A term only the rows named for a case hold. */
const word = (name: string): string => `${name}${run}`;

const ids = { mod: '', ann: '', bob: '', topic: '', open: '', thread: '', reply: '', child: '' };

const find = async (search: string, skip = 0, take = 20): Promise<string[]> => {
  const rows = await BoardArchiveSearchRepository.findPage({ search, skip, take });
  return rows.map(({ id }) => id);
};

beforeAll(async () => {
  ids.mod = await seed('user', { username: word('mod') });
  ids.ann = await seed('user', { username: word('ann') });
  ids.bob = await seed('user', { username: word('bob') });
  const text = (bodyText: string) => ({ bodyText, status: 'APPROVED', parentId: null }) as const;

  ids.topic = await seed('boardTopic', { creatorId: ids.ann, title: word('tapes') });
  await seed('boardMessage', {
    topicId: ids.topic,
    authorId: ids.bob,
    ...text(`said ${word('cassette')} once`),
  });
  ids.open = await seed('boardTopic', { creatorId: ids.ann, title: word('open') });
  const inOpen = { topicId: ids.open, authorId: ids.bob };
  ids.thread = await seed('boardMessage', { ...inOpen, ...text(word('vinyl')) });
  ids.child = await seed('boardMessage', {
    ...inOpen,
    ...text(word('flexi')),
    parentId: ids.thread,
  });
  const kept = await seed('boardMessage', { ...inOpen, ...text(word('kept')) });
  ids.reply = await seed('boardMessage', { ...inOpen, ...text(word('lathe')), parentId: kept });

  await BoardArchiveRepository.archiveMessage(ids.thread, ids.mod, at(1));
  await BoardArchiveRepository.archiveTopic(ids.topic, ids.mod, at(2));
  await BoardArchiveRepository.archiveMessage(ids.reply, ids.mod, at(3));
});

afterAll(async () => {
  await deleteRows('boardArchivedPick', { archivedBy: ids.mod });
  await removeSeeded();
});

describe('BoardArchiveSearchRepository.findPage (Docker Mongo contract)', () => {
  it.each([
    ['a topic by its title', 'tapes', () => [ids.topic]],
    ['a topic by what was said in it', 'cassette', () => [ids.topic]],
    ['a thread by its message', 'vinyl', () => [ids.thread]],
    ['a thread by one of its replies', 'flexi', () => [ids.thread]],
    ['a reply archived by itself', 'lathe', () => [ids.reply]],
    ['what is archived in a topic, by the title', 'open', () => [ids.reply, ids.thread]],
    ['nothing that is on the board', 'kept', () => []],
  ])('finds %s', async (_what, name, expected) => {
    await expect(find(word(name).toUpperCase())).resolves.toEqual(expected());
  });

  it('finds what a user started or wrote, the last archived first', async () => {
    expect([await find(`@${word('ann')}`), await find(word('bob'))]).toEqual([
      [ids.topic],
      [ids.reply, ids.topic, ids.thread],
    ]);
  });

  it('answers a page at a time, across topics and messages', async () => {
    const pages = [await find(word('bob'), 0, 2), await find(word('bob'), 2, 2)];

    expect(pages).toEqual([[ids.reply, ids.topic], [ids.thread]]);
  });

  it('answers who wrote it, who archived it and when, and where it was', async () => {
    const [row] = await BoardArchiveSearchRepository.findPage({
      search: word('lathe'),
      skip: 0,
      take: 1,
    });

    expect(row).toMatchObject({
      kind: 'message',
      topicTitle: word('open'),
      bodyText: word('lathe'),
      isReply: true,
      archivedWithin: null,
      archivedAt: at(3),
      archivedBy: word('mod'),
      author: { id: ids.bob },
    });
  });

  it('lists a message beside its topic when both are archived, and says so', async () => {
    await BoardArchiveRepository.archiveTopic(ids.open, ids.mod, at(4));

    const rows = await BoardArchiveSearchRepository.findPage({
      search: word('lathe'),
      skip: 0,
      take: 20,
    });
    await BoardArchiveRepository.restoreTopic(ids.open);

    expect(rows).toMatchObject([
      { kind: 'topic', id: ids.open },
      { kind: 'message', id: ids.reply, archivedWithin: 'topic' },
    ]);
  });
});

describe('BoardArchiveSearchRepository.findPicks (Docker Mongo contract)', () => {
  it('lists the archived tags, the last archived first, without those deleted for good', async () => {
    const tag = (name: string) => ({ kind: 'tag', value: word(name) }) as const;
    await BoardArchiveRepository.archivePick(tag('older'), ids.mod, at(1));
    await BoardArchiveRepository.archivePick(tag('newer'), ids.mod, at(2));
    await BoardDeletionRepository.deletePick(tag('deleted'), ids.mod, at(3));

    const picks = await BoardArchiveSearchRepository.findPicks();

    const mine = picks.filter(({ pick }) => pick.value.endsWith(run));
    expect(mine).toEqual([
      { pick: tag('newer'), archivedAt: at(2), archivedBy: word('mod') },
      { pick: tag('older'), archivedAt: at(1), archivedBy: word('mod') },
    ]);
  });
});
