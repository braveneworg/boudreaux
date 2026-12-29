/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessageRow,
  boardMessages,
  boardModeratorMenuButton,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardModeratorMenu,
  openBoardPageAs,
  seedBoardReply,
  seedBoardTopic,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * What a moderator deletes from the message board: it leaves for everyone,
 * its author is told why, and the archive finds it and puts it back. What a
 * moderator deletes for good is in no archive. The moderator is not an admin.
 *
 * Every user, topic and tag is this run's own. No category is deleted here:
 * that would move the topics of every other spec.
 */

const STAMP = randomUUID().slice(0, 8);
const TAG = `gone-${STAMP}`;
const THREAD_LINE = `Sleeves are late, run ${STAMP}.`;
const REPLY_LINE = `Mine came today, run ${STAMP}.`;
const KEPT_LINE = `This one stays, run ${STAMP}.`;
const GONE_LINE = `Never to be seen, run ${STAMP}.`;
const TOPIC_TITLE = `E2E sleeves ${STAMP}`;
const WHOLE_TITLE = `E2E whole topic ${STAMP}`;
const WHOLE_LINE = `Said in the whole topic, run ${STAMP}.`;

let author: StampedUser | undefined;
let moderator: StampedUser | undefined;
let topicId = '';
let wholeId = '';

test.beforeAll(async () => {
  author = await createStampedUser({ handle: `e2ewrote${STAMP}`, name: 'E2E Author' });
  moderator = await createStampedUser({ handle: `e2earch${STAMP}`, name: 'E2E Archivist' });
  await database.create('boardMember', { userId: moderator.id, role: 'MODERATOR' });
  const authorId = author.id;
  topicId = await seedBoardTopic({
    creatorId: moderator.id,
    title: TOPIC_TITLE,
    tags: [TAG],
    messages: [THREAD_LINE, KEPT_LINE, GONE_LINE].map((text) => ({ authorId, text })),
  });
  await seedBoardReply({
    topicId,
    parentText: THREAD_LINE,
    authorId: moderator.id,
    text: REPLY_LINE,
  });
  wholeId = await seedBoardTopic({
    creatorId: authorId,
    title: WHOLE_TITLE,
    messages: [{ authorId, text: WHOLE_LINE }],
  });
});

test.afterAll(async () => {
  if (moderator) {
    await database.purge('boardArchivedPick', { archivedBy: moderator.id });
  }
  await deleteBoardUsers([author, moderator]);
});

/** Go from the board to the archive by its row in the moderator's menu, and search it. */
const searchArchive = async (page: Page, term: string): Promise<void> => {
  await gotoBoard(page);
  const menu = await openBoardModeratorMenu(page);
  await menu.getByRole('link', { name: 'Archive', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Archive' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search the archive' }).fill(term);
};

const slips = (page: Page) => page.getByRole('list', { name: 'Archived topics and messages' });

test('a deleted message leaves with its replies, and is restored with them', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const authorPage = await openBoardPageAs(browser, author);
  const name = author?.username ?? '';

  await test.step('a moderator is asked first, with a soft delete already chosen', async () => {
    await gotoBoard(moderatorPage, boardTopicPath(topicId));
    await boardMessageRow(moderatorPage, THREAD_LINE)
      .getByRole('button', { name: `Delete the message by ${name}` })
      .click();
    const question = moderatorPage.getByRole('alertdialog', { name: 'Delete this message?' });
    await expect(question).toContainText('The message and its reply leave the board.');
    await expect(question.getByRole('checkbox', { name: 'Soft delete' })).toBeChecked();
    await expect(question.getByRole('checkbox', { name: 'Soft delete' })).toBeEnabled();

    await confirmBoardQuestion(moderatorPage, 'Delete');

    await expect(moderatorPage.getByText('Moved to the archive.')).toBeVisible();
    await expect(boardMessages(moderatorPage).getByText(THREAD_LINE)).toHaveCount(0);
    // Its button went with it: the keyboard is left in the panel, not at the top of the page.
    await expect(moderatorPage.getByRole('region', { name: 'Messages' })).toBeFocused();
  });

  await test.step('a guest sees nothing of it, and its author sees why', async () => {
    await gotoBoard(page, boardTopicPath(topicId));
    await expect(boardMessages(page).getByText(KEPT_LINE)).toBeVisible();
    await expect(boardMessages(page).getByText(THREAD_LINE)).toHaveCount(0);

    await gotoBoard(authorPage, boardTopicPath(topicId));
    await expect(
      boardMessageRow(authorPage, THREAD_LINE).getByText('Removed by a moderator')
    ).toBeVisible();
  });

  await test.step('the archive finds it by the reply that went with it, and restores it', async () => {
    await searchArchive(moderatorPage, REPLY_LINE);
    await expect(slips(moderatorPage)).toContainText(THREAD_LINE);
    await moderatorPage
      .getByRole('button', { name: `Restore the message by ${name} in ${TOPIC_TITLE}` })
      .click();
    await expect(moderatorPage.getByText(/^No topics or messages match/)).toBeVisible();

    await gotoBoard(page, boardTopicPath(topicId));
    const row = boardMessageRow(page, THREAD_LINE);
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: /1 reply/ })).toBeVisible();
  });

  await moderatorPage.context().close();
  await authorPage.context().close();
});

test('a deleted topic is found by its author, and its breadcrumb leads back to it restored', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const moderatorPage = await openBoardPageAs(browser, moderator);

  // As on a phone, where the panel the button is in goes off screen with the topic.
  await moderatorPage.setViewportSize({ width: 390, height: 844 });
  await gotoBoard(moderatorPage, boardTopicPath(wholeId));
  await moderatorPage.getByRole('button', { name: 'Delete this topic' }).click();
  await confirmBoardQuestion(moderatorPage, 'Delete');
  await expect(moderatorPage).toHaveURL(/\/community$/);
  await expect(moderatorPage.locator('[data-board]')).toBeFocused();
  await gotoBoard(page, boardTopicPath(wholeId));
  await expect(page.getByText('This topic is gone')).toBeVisible();

  await searchArchive(moderatorPage, `@${author?.username}`);
  await moderatorPage.getByRole('button', { name: `Restore the topic ${WHOLE_TITLE}` }).click();
  await expect(moderatorPage.getByText('Restored to the board.')).toBeVisible();

  await moderatorPage
    .getByRole('navigation', { name: 'breadcrumb' })
    .getByRole('link', { name: 'Community' })
    .click();
  await expect(moderatorPage).toHaveURL(/\/community$/);
  await gotoBoard(page, boardTopicPath(wholeId));
  await expect(boardMessages(page).getByText(WHOLE_LINE)).toBeVisible();

  await moderatorPage.context().close();
});

test('a deleted tag comes off its topics until it is restored', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const chip = page
    .getByRole('region', { name: 'Messages' })
    .getByRole('link', { name: `#${TAG}, show its topics` });

  await gotoBoard(moderatorPage, `/community?tag=${TAG}`);
  await moderatorPage.getByRole('button', { name: `Delete the tag #${TAG}` }).click();
  await confirmBoardQuestion(moderatorPage, 'Delete');
  await expect(moderatorPage.getByRole('navigation', { name: 'Sort topics' })).toBeVisible();
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(page.getByRole('heading', { level: 2, name: TOPIC_TITLE })).toBeVisible();
  await expect(chip).toHaveCount(0);

  await searchArchive(moderatorPage, TAG);
  await moderatorPage.getByRole('button', { name: `Restore the tag #${TAG}` }).click();
  await expect(moderatorPage.getByText('Restored to the board.')).toBeVisible();
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(chip).toBeVisible();

  await moderatorPage.context().close();
});

test('what a moderator deletes for good is not in the archive', async ({ browser }) => {
  test.setTimeout(120_000);
  const moderatorPage = await openBoardPageAs(browser, moderator);

  await gotoBoard(moderatorPage, boardTopicPath(topicId));
  await boardMessageRow(moderatorPage, GONE_LINE)
    .getByRole('button', { name: /^Delete the message by/ })
    .click();
  await moderatorPage.getByRole('checkbox', { name: 'Soft delete' }).click();
  await confirmBoardQuestion(moderatorPage, 'Delete for good');
  await expect(moderatorPage.getByText('Deleted for good.')).toBeVisible();

  await searchArchive(moderatorPage, GONE_LINE);
  await expect(moderatorPage.getByText(/^No topics or messages match/)).toBeVisible();
  expect(await database.count('boardMessage', { bodyText: GONE_LINE })).toBe(0);

  await moderatorPage.context().close();
});

test('the archive fits a phone, and is not there for a member', async ({ browser }) => {
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const memberPage = await openBoardPageAs(browser, author);

  await moderatorPage.setViewportSize({ width: 320, height: 640 });
  await searchArchive(moderatorPage, '');
  const overflow = await moderatorPage.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBe(0);

  // The archive's row is in the moderator's menu, and a member has no menu.
  await gotoBoard(memberPage);
  await expect(boardModeratorMenuButton(memberPage)).toHaveCount(0);
  await memberPage.goto('/community/archive');
  await expect(memberPage.getByRole('img', { name: 'page not found' })).toBeVisible();
  await expect(memberPage.getByRole('searchbox', { name: 'Search the archive' })).toHaveCount(0);

  await moderatorPage.context().close();
  await memberPage.context().close();
});
