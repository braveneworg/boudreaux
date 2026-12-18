/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  boardMessageRow,
  boardMessages,
  boardTopicLink,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The message board at /community, as its readers use it: anyone reads a
 * topic, a signed-in member starts one, posts in it, answers and votes, a
 * phone shows the list and the topic one at a time, the emoji picker puts an
 * emoji in a message, and Report abuse reaches the site's abuse reports.
 *
 * Every user is a stamped user of this run, and every topic carries the
 * run's stamp: the board is one list every worker shares.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E first record ${STAMP}`;
// More messages than a phone shows at once: the list has to scroll.
const OLDER_LINES = Array.from({ length: 12 }, (_, n) => `Older line ${n + 1}, run ${STAMP}.`);
const NEWEST_LINE = `Rain damage is provenance, run ${STAMP}.`;

const STARTED_TITLE = `E2E carpool ${STAMP}`;
const POSTED = `Leaving from the green at six, run ${STAMP}.`;
const ANSWER = `Room for one more, run ${STAMP}.`;

let starter: StampedUser | undefined;
let member: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser(prisma, { handle: `e2estart${STAMP}`, name: 'E2E Starter' });
  member = await createStampedUser(prisma, { handle: `e2emember${STAMP}`, name: 'E2E Member' });
  const authorId = starter.id;
  topicId = await seedBoardTopic(prisma, {
    creatorId: authorId,
    title: TOPIC_TITLE,
    messages: [...OLDER_LINES, NEWEST_LINE].map((text) => ({ authorId, text })),
  });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [starter, member]);
  await prisma.$disconnect();
});

test('a signed-out visitor reads a topic, and is shown the way to sign in', async ({ page }) => {
  test.setTimeout(120_000);
  await gotoBoard(page, boardTopicPath(topicId));

  await test.step('the topic opens at its newest message', async () => {
    await expect(page.getByRole('heading', { level: 2, name: TOPIC_TITLE })).toBeVisible();
    await expect(boardMessages(page).getByText(NEWEST_LINE)).toBeInViewport();
  });

  await test.step('where a message would be written, the way to sign in', async () => {
    const board = page.locator('[data-board]');
    await expect(board.getByText('Sign in to take part on the board.')).toBeVisible();
    await expect(board.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute(
      'href',
      '/signin?callbackUrl=%2Fcommunity'
    );
  });

  await test.step('the topic list finds the topic by its name', async () => {
    await page.getByRole('searchbox', { name: 'Search topics' }).fill(STAMP);

    await expect(boardTopicLink(page, TOPIC_TITLE)).toHaveAttribute('aria-current', 'true');
  });

  await test.step('the announcements ask a visitor to sign in', async () => {
    await page.getByRole('link', { name: 'Announcements', exact: true }).click();

    await expect(page.getByRole('heading', { level: 2, name: 'Announcements' })).toBeVisible();
    await expect(page.getByText('Sign in to read the announcements.')).toBeVisible();
  });
});

test('a member starts a topic, posts in it, answers and votes', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  const username = member?.username ?? '';
  await gotoBoard(page);

  await test.step('they start a topic, and it opens', async () => {
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Start a topic' });
    await dialog.getByLabel('Title').fill(STARTED_TITLE);
    await dialog.getByLabel('Description').fill('Who is driving to the show.');
    await dialog.getByLabel('Tags').fill('carpool, new-haven');
    await dialog.getByRole('button', { name: 'Create topic' }).click();

    await page.waitForURL(/\/community\?topic=[a-f0-9]{24}$/);
    await expect(page.getByRole('heading', { level: 2, name: STARTED_TITLE })).toBeVisible();
    await expect(boardTopicLink(page, STARTED_TITLE)).toHaveAttribute('aria-current', 'true');
  });

  const row = boardMessageRow(page, POSTED);

  await test.step('they post a message', async () => {
    const field = page.getByRole('textbox', { name: `Message ${STARTED_TITLE}` });
    await writeInBoardEditor(page, field, POSTED);
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    await expect(row).toBeVisible();
    await expect(field).not.toContainText(POSTED);
  });

  await test.step('a vote counts once, and the other thumb takes its place', async () => {
    await row.getByRole('button', { name: 'Thumbs up, 0' }).click();
    await expect(row.getByRole('button', { name: 'Thumbs up, 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await row.getByRole('button', { name: 'Thumbs down, 0' }).click();
    await expect(row.getByRole('button', { name: 'Thumbs down, 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(row.getByRole('button', { name: 'Thumbs up, 0' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  await test.step('they answer it in its thread', async () => {
    await row.getByRole('button', { name: 'Reply', exact: true }).click();
    const thread = row.getByRole('group', { name: `Replies to @${username}` });
    const field = thread.getByRole('textbox', { name: `Reply to @${username}` });
    await writeInBoardEditor(page, field, ANSWER);
    await thread.getByRole('button', { name: 'Reply', exact: true }).click();

    await expect(thread.getByRole('article').filter({ hasText: ANSWER })).toBeVisible();
  });

  await test.step('all of it is stored: a reload shows the same', async () => {
    await page.reload();
    await expect(page.locator('[data-board][data-hydrated="true"]')).toBeVisible();

    await expect(row.getByRole('button', { name: '1 reply' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Thumbs down, 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(boardTopicLink(page, STARTED_TITLE)).toContainText('2 replies');
  });

  await page.context().close();
});

test('a phone shows the list, then the topic at its newest message, then the list again', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoBoard(page);
  const topicSearch = page.getByRole('searchbox', { name: 'Search topics' });
  const messageSearch = page.getByRole('searchbox', { name: 'Search messages' });

  await test.step('the list alone', async () => {
    await expect(topicSearch).toBeVisible();
    await expect(messageSearch).toBeHidden();
  });

  await test.step('a topic takes its place, open at the newest message', async () => {
    await topicSearch.fill(STAMP);
    await boardTopicLink(page, TOPIC_TITLE).click();

    await expect(page.getByRole('link', { name: 'Back to topics' })).toBeVisible();
    await expect(topicSearch).toBeHidden();
    await expect(boardMessages(page).getByText(NEWEST_LINE)).toBeInViewport();
  });

  await test.step('the way back leads to the list', async () => {
    await page.getByRole('link', { name: 'Back to topics' }).click();

    await expect(topicSearch).toBeVisible();
    await expect(messageSearch).toBeHidden();
  });
});

test('a member picks an emoji from the picker, and it lands in their message', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page, boardTopicPath(topicId));
  const field = page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` });
  // The picker is the real one: its emoji come from /api/emoji-data. Its
  // search is found by its own marker: the board has two search boxes too.
  const search = page.locator('input[frimousse-search]');

  await test.step('the picker opens, and its search takes the keys', async () => {
    await page.getByRole('button', { name: 'Emoji', exact: true }).click();
    await search.click();

    await expect(search).toBeFocused();
  });

  await test.step('a search finds an emoji, and picking it closes the picker', async () => {
    await search.fill('thumbs');
    await page.getByRole('gridcell', { name: 'thumbs up' }).click();

    await expect(search).toBeHidden();
    await expect(field).toContainText('👍');
  });

  await test.step('Escape closes the picker and leaves the message alone', async () => {
    await page.getByRole('button', { name: 'Emoji', exact: true }).click();
    await expect(search).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(search).toBeHidden();
    await expect(field).toContainText('👍');
  });

  await page.context().close();
});

test('Report abuse opens the site’s abuse report, which refuses a report on yourself', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);

  await page.getByRole('button', { name: 'Report abuse' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report abuse' });
  // Their own name: a report that went through would write to every admin.
  await dialog.getByLabel('Username').fill(`@${member?.username ?? ''}`);
  await dialog.getByRole('button', { name: 'Send report' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('You cannot report your own account.');

  await page.context().close();
});
