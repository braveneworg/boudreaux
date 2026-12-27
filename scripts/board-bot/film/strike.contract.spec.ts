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

const seedMessage = (authorId: string, createdAt: Date, bodyText: string) =>
  database.create('boardMessage', {
    authorId,
    topicId,
    bodyHtml: `<p>${bodyText}</p>`,
    bodyText,
    createdAt,
  });

beforeAll(async () => {
  database = openOwnDatabase();
  const { id: bot } = await database.create('user', {
    username: 'side-b-bot',
    email: 'side-b-bot@board-bot.invalid',
  });
  topicId = await seedTopic(bot, 'There before', before);
  await seedTopic(bot, 'Started on film', during);
  await seedMessage(bot, before, 'posted');
  await seedMessage(bot, during, 'filmed');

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
});
