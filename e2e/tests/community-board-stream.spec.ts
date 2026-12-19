/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  boardMessages,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page, Request } from '@playwright/test';

/**
 * The board is told when to read again: what a member posts reaches
 * another reader's open topic over the board's event stream, and not on
 * that reader's next poll.
 *
 * The reader's page runs on a clock the test moves, so the test decides
 * whether a poll can have happened: it stops that clock, lets the writer
 * post, and moves it on by less than the ten seconds a poll waits. Real
 * time proves nothing here. Other specs write to the board at the same
 * moment, each write tells this reader's page too, and the page spaces its
 * reads five seconds apart.
 *
 * For the same reason a write of another spec's can be what tells this
 * reader. That a post signals is pinned by `board-action-signals.spec.ts`;
 * run alone, this test fails when it does not.
 *
 * `community-board-polling.spec.ts` proves the polling underneath, with a
 * message stored behind the server's back, which no stream is told of.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E push ${STAMP}`;
const FIRST_LINE = `Load-in at four, run ${STAMP}.`;
const POSTED = `Sound check at five, run ${STAMP}.`;

/**
 * How far the reader's clock is moved on after the post, in milliseconds:
 * the second a board may wait before it reads a change, the five seconds
 * it leaves between two reads, and half a second over. An open topic polls
 * ten seconds after its last read, so no poll falls inside this.
 */
const PUSHED_WITHIN_MS = 6_500;

/** A step of the reader's clock while the read it asked for arrives and is drawn. */
const DRAW_STEP_MS = 50;

/** Far enough ahead that the reader's clock has not passed it. */
const AHEAD_MS = 60_000;

let writer: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  writer = await createStampedUser(prisma, { handle: `e2epush${STAMP}`, name: 'E2E Writer' });
  topicId = await seedBoardTopic(prisma, {
    creatorId: writer.id,
    title: TITLE,
    messages: [{ authorId: writer.id, text: FIRST_LINE }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [writer]);
  await prisma.$disconnect();
});

const isMessagesRead = (url: string): boolean => new URL(url).pathname === '/api/board/messages';

/**
 * Count the page's reads of the open topic's messages that are still on
 * their way. Call it before the page is opened.
 */
const watchMessagesReads = (page: Page): (() => number) => {
  let onTheirWay = 0;
  const landed = (request: Request): void => {
    if (isMessagesRead(request.url())) {
      onTheirWay -= 1;
    }
  };
  page.on('request', (request) => {
    if (isMessagesRead(request.url())) {
      onTheirWay += 1;
    }
  });
  page.on('requestfinished', landed);
  page.on('requestfailed', landed);

  return () => onTheirWay;
};

/**
 * Stop the reader's clock, and wait for the reads it had asked for. Every
 * read the page makes starts from a timer, so from here it makes none
 * until the test moves its clock.
 *
 * Jumping the clock ahead runs each timer that was due once, the topic's
 * poll among them. When that poll is answered the page counts its ten
 * seconds again from where the clock now stands.
 */
const stopClock = async (page: Page, readsOnTheirWay: () => number): Promise<void> => {
  await page.clock.pauseAt(Date.now() + AHEAD_MS);
  await expect.poll(readsOnTheirWay).toBe(0);
};

test('a message a member posts reaches another reader’s open topic without a poll', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const readsOnTheirWay = watchMessagesReads(page);
  await page.clock.install();
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(boardMessages(page).getByText(FIRST_LINE)).toBeVisible();
  const writerPage = await openBoardPageAs(browser, writer);
  await gotoBoard(writerPage, boardTopicPath(topicId));
  const field = writerPage.getByRole('textbox', { name: `Message ${TITLE}` });
  await writeInBoardEditor(writerPage, field, POSTED);
  await stopClock(page, readsOnTheirWay);

  await writerPage.getByRole('button', { name: 'Send', exact: true }).click();
  // The writer's page shows the message once the server has stored it,
  // and the server tells the open boards before it answers the writer.
  await expect(boardMessages(writerPage).getByText(POSTED)).toBeVisible();
  await page.clock.runFor(PUSHED_WITHIN_MS);

  // The read is asked for; the page draws its answer as its clock steps.
  // The steps come to under a second, so there is still no poll.
  await expect(async () => {
    await page.clock.runFor(DRAW_STEP_MS);
    await expect(boardMessages(page).getByText(POSTED)).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 15_000 });
  await writerPage.context().close();
});
