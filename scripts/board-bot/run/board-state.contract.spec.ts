/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { UNWANTED_ADDRESS } from '../plan/compose';
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { readBoard, type BoardState } from './board-state';

import type { ToolDatabase } from '../../database/open-database';

// Contract: what the planners are told of the board is what is stored on it.
// The spec has a database of its own, dropped after it.

const AT = new Date('2026-03-01T10:00:00Z');
const APPROVED_AT = new Date('2026-03-01T12:00:00Z');
const HTML = '<p>words</p>';

let database: ToolDatabase;
let state: BoardState;
let ids: { bot: string; member: string; topic: string; thread: string; held: string };

const seedUser = async (username: string, email: string): Promise<string> =>
  (await database.create('user', { username, email, name: username })).id;

const seedMessage = async (
  row: Partial<Parameters<typeof database.create<'boardMessage'>>[1]>
): Promise<string> =>
  (
    await database.create('boardMessage', {
      topicId: ids.topic,
      authorId: ids.bot,
      bodyHtml: HTML,
      bodyText: 'words',
      createdAt: AT,
      ...row,
    })
  ).id;

beforeAll(async () => {
  database = openOwnDatabase();
  const bot = await seedUser('side-b-bot', 'side-b-bot@board-bot.invalid');
  const member = await seedUser('a-member', 'a-member@example.com');
  const topicOf = async (creatorId: string, category: 'VINYL' | 'ZINES'): Promise<string> =>
    (
      await database.create('boardTopic', {
        creatorId,
        title: category,
        description: 'About it.',
        category,
        accent: 'yellow',
        createdAt: AT,
      })
    ).id;
  ids = { bot, member, topic: await topicOf(bot, 'VINYL'), thread: '', held: '' };
  const membersTopic = await topicOf(member, 'ZINES');

  ids.thread = await seedMessage({ bodyText: 'a thread', replyCount: 1 });
  ids.held = await seedMessage({ bodyText: 'see https://x.test', hasLink: true, status: 'HELD' });
  await seedMessage({ parentId: ids.thread, bodyText: 'a reply' });
  await seedMessage({ isDescription: true, bodyText: 'About it.' });
  await seedMessage({
    bodyText: 'a link https://y.test',
    hasLink: true,
    decidedAt: APPROVED_AT,
  });
  await seedMessage({ bodyText: 'put away', archivedAt: AT });
  await seedMessage({ bodyText: 'gone', hiddenAt: AT });
  await seedMessage({
    bodyText: `Cheap ${UNWANTED_ADDRESS}1234`,
    hasLink: true,
    status: 'REMOVED',
  });
  await seedMessage({ authorId: member, bodyText: 'a member wrote this' });
  await seedMessage({ authorId: member, topicId: membersTopic, bodyText: 'elsewhere' });
  const drawn = await seedMessage({ bodyText: 'drawn' });
  const filmed = await seedMessage({ bodyText: 'filmed' });
  await database.create('boardPicture', {
    authorId: bot,
    messageId: drawn,
    uploadKey: 'k1',
    uploadBytes: 1,
    uploadType: 'image/png',
  });
  await database.create('boardAttachment', {
    authorId: bot,
    messageId: filmed,
    kind: 'VIDEO',
    fileName: 'desktop-reply.mp4',
    uploadKey: 'k2',
    uploadBytes: 1,
    uploadType: 'video/mp4',
  });
  await database.create('boardVote', {
    messageId: ids.thread,
    topicId: ids.topic,
    userId: bot,
    value: 1,
  });
  await database.create('boardVote', {
    messageId: ids.thread,
    topicId: ids.topic,
    userId: member,
    value: 1,
  });
  state = await readBoard(database);
});

afterAll(async () => {
  await dropOwnDatabase(database);
});

describe('readBoard (Docker Mongo contract)', () => {
  it('knows the bots by their addresses, and nobody else', () => {
    expect([...state.ids]).toEqual([['side-b-bot', ids.bot]]);
  });

  it('knows the topics the bots started, with the threads that wait for a moderator', () => {
    expect(state.topics).toEqual([
      { id: ids.topic, category: 'VINYL', at: AT, title: 'VINYL', have: 5 },
    ]);
  });

  it('counts as threads only what a bot wrote and every reader sees', () => {
    expect(state.threads.map(({ text }) => text).sort()).toEqual([
      'a link https://y.test',
      'a thread',
      'drawn',
      'filmed',
    ]);
    expect(state.threads.find(({ id }) => id === ids.thread)).toMatchObject({
      author: 'side-b-bot',
      topicId: ids.topic,
      at: AT,
      replies: 1,
    });
  });

  it('dates a thread that waited from when it was let through: nobody could answer it before', () => {
    expect(state.threads.find(({ text }) => text.startsWith('a link'))?.at).toEqual(APPROVED_AT);
  });

  it('counts what they carry, waiting or not, and what the moderators removed', () => {
    expect(state.have).toEqual({ links: 2, pictures: 1, unwanted: 1 });
    expect(state.clips).toEqual(['desktop-reply.mp4']);
  });

  it('finds what still waits for a moderator', () => {
    expect(state.held).toEqual([
      { id: ids.held, topicId: ids.topic, at: AT, text: 'see https://x.test' },
    ]);
  });

  it('knows the votes the bots cast', () => {
    expect(state.votes).toEqual([{ messageId: ids.thread, voter: 'side-b-bot' }]);
  });

  it('remembers everything the bots wrote, shown or not', () => {
    expect(state.already).toHaveLength(10);
    expect(state.already.map(({ text }) => text)).not.toContain('a member wrote this');
  });
});
