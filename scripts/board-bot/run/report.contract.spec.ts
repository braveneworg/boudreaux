/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dropOwnDatabase, openOwnDatabase } from '../test-utils/own-database';
import { reportOn, type Report } from './report';

import type { ToolDatabase } from '../../database/open-database';

// Contract: what a run did not finish is called a problem, and not only counted.

let database: ToolDatabase;
let report: Report;

beforeAll(async () => {
  database = openOwnDatabase();
  const { id: authorId } = await database.create('user', {
    username: 'side-b-bot',
    email: 'side-b-bot@board-bot.invalid',
    createdAt: new Date('2026-01-01T10:00:00Z'),
  });
  const { id: topicId } = await database.create('boardTopic', {
    creatorId: authorId,
    title: 'A topic',
    description: 'About it.',
    accent: 'yellow',
    createdAt: new Date('2026-01-02T10:00:00Z'),
  });
  await database.create('boardMessage', {
    authorId,
    topicId,
    bodyHtml: '<p>x</p>',
    bodyText: 'x',
    status: 'HELD',
    createdAt: new Date('2026-01-03T10:00:00Z'),
  });
  report = await reportOn(database, { threads: 1, clips: 0 });
});

afterAll(() => dropOwnDatabase(database));

describe('reportOn (Docker Mongo contract)', () => {
  it('names what is missing, and what still waits for a moderator', () => {
    expect(report.problems).toEqual([
      'Missing: 43 of 44 topics. Run it again: it does the rest.',
      'Missing: 1 of 1 threads. Run it again: it does the rest.',
      'Missing: 1 of 1 messages for the moderators to remove. Run it again: it does the rest.',
      'Waiting for a moderator: 1 messages. Run it again: it decides on them.',
    ]);
  });
});
