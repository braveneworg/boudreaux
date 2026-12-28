/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { strikeSet } from './strike';

import type { ToolDatabase } from '../../database/open-database';

// Contract: filming leaves the board as it found it.

const FILMED_AT = new Date('2026-12-27T12:00:00Z');
const before = new Date('2026-12-27T11:00:00Z');
const during = new Date('2026-12-27T12:05:00Z');

let database: ToolDatabase;
let topicId: string;
let bot: string;

const seedTopic = async (creatorId: string, title: string, createdAt: Date): Promise<string> =>
  (
    await database.create('boardTopic', {
      creatorId,
      title,
      description: 'About it.',
      accent: 'yellow',
      replyCount: 2,
      createdAt,
    })
  ).id;

const seedMessage = async (
  createdAt: Date,
  bodyText: string,
  more: { parentId?: string; replyCount?: number; upCount?: number } = {}
): Promise<string> =>
  (
    await database.create('boardMessage', {
      authorId: bot,
      topicId,
      bodyHtml: `<p>${bodyText}</p>`,
      bodyText,
      createdAt,
      ...more,
    })
  ).id;

const seedBot = async (username: string): Promise<string> =>
  (await database.create('user', { username, email: `${username}@board-bot.invalid` })).id;

beforeAll(async () => {
  database = openOwnDatabase();
  bot = await seedBot('side-b-bot');
  const other = await seedBot('low-end-bot');
  topicId = await seedTopic(bot, 'There before', before);
  await seedTopic(bot, 'Started on film', during);
  // As the board counted them while the cameras ran: one filmed reply and one filmed vote.
  const parentId = await seedMessage(before, 'posted', { replyCount: 1, upCount: 2 });
  await seedMessage(during, 'filmed');
  await seedMessage(during, 'filmed reply', { parentId });
  const vote = { messageId: parentId, topicId, value: 1 };
  await database.create('boardVote', { ...vote, userId: bot, createdAt: before });
  await database.create('boardVote', { ...vote, userId: other, createdAt: during });

  await strikeSet(database, FILMED_AT);
});

afterAll(() => dropOwnDatabase(database));

describe('strikeSet (Docker Mongo contract)', () => {
  it('takes what was posted on film, and counts the topic again', async () => {
    const topics = await database.find('boardTopic', { title: { $ne: '' } });
    const messages = await database.find('boardMessage', { topicId });

    expect(topics.map(({ title, replyCount }) => [title, Number(replyCount)])).toEqual([
      ['There before', 1],
    ]);
    expect(messages.map(({ bodyText }) => bodyText)).toEqual(['posted']);
  });

  it('takes the filmed vote and reply off the counts of what was there before', async () => {
    const { replyCount, upCount } = await database.get('boardMessage', { bodyText: 'posted' });

    expect([Number(replyCount), Number(upCount)]).toEqual([0, 1]);
  });
});
