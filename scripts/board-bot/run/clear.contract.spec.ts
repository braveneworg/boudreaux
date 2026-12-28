/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { applyClearing, readClearing, type Clearing } from './clear';

import type { ToolDatabase } from '../../database/open-database';

// Contract: clearing takes what the bots made with its files, and leaves
// every row and file of a member's.

const removed: string[] = [];
const files = {
  remove: async (bucket: 'uploads' | 'media', keys: readonly string[]): Promise<void> => {
    removed.push(...keys.map((key) => `${bucket}/${key}`));
  },
};

/** How many topics there were after each that went. */
const topicsLeft: number[] = [];

let database: ToolDatabase;
let clearing: Clearing;
let ids: { keptTopic: string; answered: string; answer: string };

const seedUser = async (username: string, email: string): Promise<string> =>
  (await database.create('user', { username, email })).id;

const seedTopic = async (creatorId: string, title: string): Promise<string> =>
  (
    await database.create('boardTopic', {
      creatorId,
      title,
      description: 'About it.',
      accent: 'yellow',
      replyCount: 9,
    })
  ).id;

const seedMessage = async (
  authorId: string,
  topicId: string,
  more: { parentId?: string; isDescription?: boolean } = {}
): Promise<string> =>
  (
    await database.create('boardMessage', {
      authorId,
      topicId,
      bodyHtml: '<p>x</p>',
      bodyText: 'x',
      ...more,
    })
  ).id;

const seedPicture = async (authorId: string, messageId: string | null, name: string) => {
  await database.create('boardPicture', {
    authorId,
    messageId,
    uploadKey: `uploads/${name}`,
    uploadBytes: 1,
    uploadType: 'image/png',
    copyKey: `copies/${name}/copy.jpg`,
    cardKey: `copies/${name}/card.webp`,
  });
};

const seedVote = async (userId: string, messageId: string, topicId: string) => {
  await database.create('boardVote', { userId, messageId, topicId, value: 1 });
  await database.update('boardMessage', { _id: messageId }, { upCount: 2 });
};

beforeAll(async () => {
  database = openOwnDatabase();
  const bot = await seedUser('side-b-bot', 'side-b-bot@board-bot.invalid');
  const other = await seedUser('low-end-bot', 'low-end-bot@board-bot.invalid');
  const member = await seedUser('a-member', 'a-member@example.com');
  const keptTopic = await seedTopic(bot, 'Answered');
  const goneTopic = await seedTopic(other, 'Bots only');
  await seedMessage(bot, keptTopic, { isDescription: true });
  const answered = await seedMessage(bot, keptTopic);
  const answer = await seedMessage(member, keptTopic, { parentId: answered });
  const drawn = await seedMessage(other, keptTopic);
  await seedMessage(other, goneTopic);
  await seedPicture(other, drawn, 'drawn');
  await seedPicture(other, null, 'draft');
  await seedPicture(member, null, 'theirs');
  await seedVote(member, drawn, keptTopic);
  await seedVote(member, answered, keptTopic);
  await seedVote(other, answered, keptTopic);
  ids = { keptTopic, answered, answer };

  clearing = await readClearing(database);
  await applyClearing(database, {
    store: files,
    afterTopic: async () => {
      topicsLeft.push(await database.count('boardTopic', { title: { $ne: '' } }));
    },
  });
});

afterAll(() => dropOwnDatabase(database));

describe('clearing the board (Docker Mongo contract)', () => {
  it('says beforehand what goes and what stays', () => {
    expect([clearing.topicIds.length, clearing.messageIds.length, clearing.botIds.length]).toEqual([
      1, 2, 1,
    ]);
    expect(clearing.kept.messageIds).toEqual([ids.answered]);
  });

  it('leaves a member’s words, the thread they are in, and the topic, counted afresh', async () => {
    const topics = await database.find('boardTopic', { title: { $in: ['Answered', 'Bots only'] } });
    const left = await database.find('boardMessage', { topicId: ids.keptTopic });

    expect(topics.map(({ id, replyCount }) => [id, Number(replyCount)])).toEqual([
      [ids.keptTopic, 2],
    ]);
    expect(left.filter(({ isDescription }) => !isDescription).map(({ id }) => id)).toEqual([
      ids.answered,
      ids.answer,
    ]);
  });

  it('leaves the accounts of members, and of the bots whose words stay', async () => {
    const users = await database.find('user', { username: { $ne: '' } });

    expect(users.map(({ username }) => username)).toEqual(['side-b-bot', 'a-member']);
  });

  it('removes the files of what it deletes, wherever they are kept, and no others', () => {
    expect(removed.sort()).toEqual([
      'media/media/submissions/draft/card.webp',
      'media/media/submissions/draft/copy.jpg',
      'media/media/submissions/drawn/card.webp',
      'media/media/submissions/drawn/copy.jpg',
      'uploads/copies/draft/card.webp',
      'uploads/copies/draft/copy.jpg',
      'uploads/copies/drawn/card.webp',
      'uploads/copies/drawn/copy.jpg',
      'uploads/uploads/draft',
      'uploads/uploads/drawn',
    ]);
  });

  it('counts the votes afresh on what stays, without those of the bots that went', async () => {
    const { upCount } = await database.get('boardMessage', { _id: ids.answered });

    expect(Number(upCount)).toBe(1);
  });

  it('tells of each topic once it is gone', () => {
    expect(topicsLeft).toEqual([1]);
  });

  it('finds nothing more the second time', async () => {
    const again = await readClearing(database);

    expect([again.topicIds, again.messageIds, again.botIds, again.files]).toEqual([[], [], [], []]);
  });
});
