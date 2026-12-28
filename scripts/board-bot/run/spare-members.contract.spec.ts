/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { applyClearing } from './clear';

import type { ToolDatabase } from '../../database/open-database';

// Contract: a member who writes while the board is being cleared keeps their words.

let database: ToolDatabase;
let member: string;
let bot: string;
let topicId: string;
let thread: string;
/** The names of the files that were deleted. */
const removed: string[] = [];

const seedUser = async (username: string, email: string): Promise<string> =>
  (await database.create('user', { username, email })).id;

const seedMessage = async (authorId: string, parentId: string | null = null): Promise<string> =>
  (
    await database.create('boardMessage', {
      authorId,
      topicId,
      parentId,
      bodyHtml: '<p>x</p>',
      bodyText: 'x',
    })
  ).id;

const seedPicture = async (messageId: string | null): Promise<string> =>
  (
    await database.create('boardPicture', {
      authorId: bot,
      messageId,
      uploadKey: 'uploads/drawn',
      uploadBytes: 1,
      uploadType: 'image/png',
    })
  ).id;

/** Clears the board while a member acts: after it was read, and just before anything is deleted. */
const clearWhile = async (act: () => Promise<unknown>): Promise<void> => {
  let hasActed = false;
  removed.length = 0;
  const remove = async (_bucket: string, keys: readonly string[]): Promise<void> => {
    removed.push(...keys);
    if (hasActed) return;
    hasActed = true;
    await act();
  };
  await applyClearing(database, { store: { remove } });
};

beforeEach(async () => {
  database = openOwnDatabase();
  bot = await seedUser('side-b-bot', 'side-b-bot@board-bot.invalid');
  member = await seedUser('a-member', 'a-member@example.com');
  const topic = await database.create('boardTopic', {
    creatorId: bot,
    title: 'A topic',
    description: 'About it.',
    accent: 'yellow',
  });
  topicId = topic.id;
  thread = await seedMessage(bot);
});

afterEach(() => dropOwnDatabase(database));

describe('clearing while a member writes (Docker Mongo contract)', () => {
  it('spares the topic they write in, and the account of whoever started it', async () => {
    await clearWhile(() => seedMessage(member));

    const left = await database.find('boardMessage', { topicId });
    expect(left.map(({ authorId }) => authorId)).toContain(member);
    await expect(database.count('boardTopic', { _id: topicId })).resolves.toBe(1);
    await expect(database.count('user', { _id: bot })).resolves.toBe(1);
  });

  it('spares the thread they answer in a topic that stays', async () => {
    await seedMessage(member);

    await clearWhile(() => seedMessage(member, thread));

    await expect(database.count('boardMessage', { _id: thread })).resolves.toBe(1);
    await expect(database.count('boardMessage', { parentId: thread })).resolves.toBe(1);
  });

  it('leaves the picture of a thread they answer while an earlier topic goes', async () => {
    await seedMessage(member);
    await database.create('boardTopic', {
      creatorId: bot,
      title: 'Goes first',
      description: 'About it.',
      accent: 'yellow',
    });
    await seedPicture(thread);

    await clearWhile(() => seedMessage(member, thread));

    expect(removed).toEqual([]);
    await expect(database.count('boardPicture', { messageId: thread })).resolves.toBe(1);
  });

  it('deletes the copies of a picture whose re-encode was never heard of', async () => {
    const pictureId = await seedPicture(null);

    await clearWhile(async () => undefined);

    expect(removed).toContain(`copies/${bot}/${pictureId}/copy.jpg`);
  });

  it('takes everything of the bots’ when nobody writes', async () => {
    await clearWhile(async () => undefined);

    await expect(database.count('boardTopic', { _id: topicId })).resolves.toBe(0);
    await expect(database.count('boardMessage', { topicId })).resolves.toBe(0);
    await expect(database.count('user', { _id: bot })).resolves.toBe(0);
  });
});
