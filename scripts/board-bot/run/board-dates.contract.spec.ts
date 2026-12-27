/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { boardDates } from './board-dates';

import type { ToolDatabase } from '../../database/open-database';

// Contract: a date the bot sets is the one the site reads back. Mongoose
// keeps `createdAt` from being changed, and stamps `updatedAt` itself.

const AT = new Date('2026-03-01T10:00:00Z');
const LATER = new Date('2026-03-02T10:00:00Z');
const START = new Date('2026-04-01T10:00:00Z');

let database: ToolDatabase;
let userId: string;
let topicId: string;
let messageId: string;
let posted: string;

beforeAll(async () => {
  database = openOwnDatabase();
  userId = (await database.create('user', { username: 'a-bot', email: 'a@board-bot.invalid' })).id;
  topicId = (
    await database.create('boardTopic', {
      creatorId: userId,
      title: 'Vinyl',
      description: 'About it.',
      accent: 'yellow',
    })
  ).id;
  const words = { topicId, authorId: userId, bodyHtml: '<p>x</p>', bodyText: 'x' };
  await database.create('boardMessage', { ...words, isDescription: true });
  await database.create('boardMessage', { ...words, bodyText: 'before' });
  messageId = (await database.create('boardMessage', words)).id;
  await database.create('boardPicture', {
    authorId: userId,
    messageId,
    uploadKey: 'k',
    uploadBytes: 1,
    uploadType: 'image/png',
  });
  await database.create('boardVote', { messageId, topicId, userId, value: 1 });

  const dates = await boardDates(database);
  await dates.topic(topicId, AT);
  posted = await dates.posted({ authorId: userId, topicId, parentId: null, since: START }, AT);
  await dates.decision(messageId, LATER);
  await dates.votes([{ messageId, userId, at: LATER }]);
});

afterAll(() => dropOwnDatabase(database));

describe('boardDates (Docker Mongo contract)', () => {
  it('dates a topic, and its description with it', async () => {
    const topic = await database.get('boardTopic', { _id: topicId });
    const description = await database.get('boardMessage', { topicId, isDescription: true });

    expect([topic.createdAt, topic.updatedAt, description.createdAt]).toEqual([AT, AT, AT]);
  });

  it('dates the newest message its author posted, its picture and the decision on it', async () => {
    expect(posted).toBe(messageId);

    const message = await database.get('boardMessage', { _id: messageId });
    const picture = await database.get('boardPicture', { messageId });

    expect([message.createdAt, message.decidedAt, message.updatedAt]).toEqual([AT, LATER, LATER]);
    expect(picture.createdAt).toEqual(AT);
  });

  it('dates a vote', async () => {
    expect((await database.get('boardVote', { messageId })).createdAt).toEqual(LATER);
  });

  it('leaves no trace of the day of the run on what it settles', async () => {
    const userOf = (name: string) => ({ username: name, email: `${name}@board-bot.invalid` });
    const settled = await database.create('user', {
      ...userOf('settled'),
      createdAt: AT,
      uploadAgreementAt: new Date(),
    });
    await database.create('boardMember', { userId: settled.id, attachAllowedAt: new Date() });
    const other = await database.create('user', userOf('other'));
    const otherMember = await database.create('boardMember', {
      userId: other.id,
      attachAllowedAt: LATER,
    });

    await (await boardDates(database)).settle([settled.id]);

    const user = await database.get('user', { _id: settled.id });
    const member = await database.get('boardMember', { userId: settled.id });
    expect([user.updatedAt, user.uploadAgreementAt]).toEqual([AT, AT]);
    expect([member.createdAt, member.attachAllowedAt, member.attachExemptAt]).toEqual([
      AT,
      AT,
      null,
    ]);
    expect(await database.get('boardMember', { userId: other.id })).toEqual(otherMember);
  });

  it('takes no votes to date', async () => {
    await expect((await boardDates(database)).votes([])).resolves.toBeUndefined();
  });

  it('says so when nothing was posted since the bot began to write', async () => {
    const dates = await boardDates(database);
    const since = new Date('2999-01-01T00:00:00Z');

    await expect(
      dates.posted({ authorId: userId, topicId, parentId: null, since }, AT)
    ).rejects.toThrow('The post was not stored');
  });

  it('says so when a topic is not there', async () => {
    const dates = await boardDates(database);

    await expect(dates.topic('665f1f77bcf86cd799439011', AT)).rejects.toThrow('No topic');
  });
});
