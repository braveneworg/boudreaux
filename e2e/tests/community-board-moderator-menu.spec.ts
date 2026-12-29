/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardModeratorMenu,
  boardModeratorMenuButton,
  boardModeratorMenuSlides,
  boardTopicPath,
  boardTopicStrips,
  deleteBoardUsers,
  gotoBoard,
  openBoardModeratorMenu,
  seedBoardTopic,
} from '../helpers/board';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * A moderator's and an admin's rows wait in a menu at the top right of the
 * topics, so the topics have the column. The menu opens over the list and
 * takes no room from it. The room is the browser's, so it is proved here
 * and not in a unit spec, whose page lays nothing out. How the menu slides
 * is in `community-board-moderator-menu-slide.spec.ts`.
 *
 * Every test only reads the seeded topics and the seeded admin, so they may
 * share them.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_COUNT = 5;

/** A window with room for four topics under the column's head. */
const ROOMY = { width: 1440, height: 1000 };
/** A window with two columns, in which the topics column is as narrow as it gets. */
const NARROW_COLUMN = { width: 1024, height: 768 };
/** The narrowest phone: one column, narrower still. */
const NARROW_PHONE = { width: 320, height: 640 };
/** A window too short for every row of the menu. */
const SHORT = { width: 1024, height: 600 };

/** What each row starts with: the first ends in a count. */
const EVERY_ROW = [
  /^Awaiting approval/,
  /^Who can attach/,
  /^Archive/,
  /^Removed members/,
  /^Moderators/,
  /^Reported members/,
];

let starter: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2emenu${STAMP}`, name: 'E2E Starter' });
  for (let number = 1; number <= TOPIC_COUNT; number += 1) {
    topicId = await seedBoardTopic({
      creatorId: starter.id,
      title: `E2E menu ${number} ${STAMP}`,
      messages: [{ authorId: starter.id, text: `Room for topic ${number}, run ${STAMP}.` }],
    });
  }
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

/** The topics column, and the list of topics that scrolls in it. */
const topicsPanel = (page: Page): Locator => page.locator('[data-board-panel="topics"]');
const topicList = (page: Page): Locator => topicsPanel(page).locator('[data-board-scroller]');

/**
 * The board in a window of this size, narrowed to this run's topics, so
 * another spec's topics do not change how many fit. It opens on one of the
 * topics, or at `path`: where one column fits, the list shows only at the
 * board's own address.
 *
 * It waits for the search's own answer: the list holds topics before the
 * search is asked for, and counting those would be no wait at all.
 */
const openBoard = async (
  page: Page,
  size: { width: number; height: number },
  path = boardTopicPath(topicId)
): Promise<void> => {
  await page.setViewportSize(size);
  await gotoBoard(page, path);
  const searched = page.waitForResponse(
    (response) => response.url().includes(`search=${STAMP}`) && response.ok()
  );
  await page.getByRole('searchbox', { name: 'Search topics' }).fill(STAMP);
  await searched;
  await expect(boardTopicStrips(page)).toHaveCount(TOPIC_COUNT);
};

/** How many topics show whole in the list, their boxes and the list's read in one frame. */
const wholeTopicsShown = (page: Page): Promise<number> =>
  topicList(page).evaluate((list) => {
    const { top, bottom } = list.getBoundingClientRect();

    return [...list.querySelectorAll('[data-board-topic]')]
      .map((strip) => strip.getBoundingClientRect())
      .filter((strip) => strip.top >= top - 0.5 && strip.bottom <= bottom + 0.5).length;
  });

test('a member has no menu, and no link to the announcements', async ({ userPage }) => {
  await openBoard(userPage, ROOMY);

  // The head of the column is drawn, where the menu's button would be.
  await expect(userPage.getByRole('button', { name: 'Create' })).toBeVisible();
  await expect(boardModeratorMenuButton(userPage)).toHaveCount(0);
  await expect(userPage.getByRole('link', { name: /Announcements/ })).toHaveCount(0);
});

test('an admin’s rows wait in a menu that is shut, and four topics show', async ({ adminPage }) => {
  await openBoard(adminPage, ROOMY);

  await expect(boardModeratorMenuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
  await expect(adminPage.getByRole('link', { name: /^Awaiting approval/ })).toHaveCount(0);
  expect(await wholeTopicsShown(adminPage)).toBeGreaterThanOrEqual(4);
});

test('the menu opens over the topics and takes no room from them', async ({ adminPage }) => {
  await openBoard(adminPage, ROOMY);
  const [shut] = await edgesOfAll([topicList(adminPage)]);

  const menu = await openBoardModeratorMenu(adminPage);

  await expect(menu.getByRole('link')).toHaveText(EVERY_ROW);
  // Once the slide has ended, so the menu is measured at its full height.
  await expect.poll(() => boardModeratorMenuSlides(adminPage)).toEqual([]);
  const [open, over] = await edgesOfAll([topicList(adminPage), menu]);
  expect(open).toEqual(shut);
  expect(over.bottom).toBeGreaterThan(open.top);
  expect(await wholeTopicsShown(adminPage)).toBeGreaterThanOrEqual(4);
});

for (const [where, size, path] of [
  ['two columns fit', NARROW_COLUMN, undefined],
  ['one column fits', NARROW_PHONE, '/community'],
] as const) {
  test(`the menu’s button stays inside the narrowest column where ${where}`, async ({
    adminPage,
  }) => {
    await openBoard(adminPage, size, path);

    // The search field runs from one edge of the column's room to the other.
    const [button, field, heading] = await edgesOfAll([
      boardModeratorMenuButton(adminPage),
      adminPage.getByRole('searchbox', { name: 'Search topics' }),
      adminPage.getByRole('heading', { level: 2, name: 'Topics' }),
    ]);

    expect(button.right).toBeLessThanOrEqual(field.right + 0.5);
    expect(heading.left).toBeGreaterThanOrEqual(field.left - 0.5);
  });
}

test('in a window too short for every row, the menu stops at the column’s foot and its rows scroll', async ({
  adminPage,
}) => {
  await openBoard(adminPage, SHORT);

  const menu = await openBoardModeratorMenu(adminPage);
  await expect.poll(() => boardModeratorMenuSlides(adminPage)).toEqual([]);

  const [column, rows] = await edgesOfAll([topicsPanel(adminPage), menu]);
  expect(rows.bottom).toBeLessThanOrEqual(column.bottom);
  expect(await menu.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);
  // The last row is reached by scrolling the menu, not the page.
  await menu.getByRole('link', { name: 'Reported members' }).scrollIntoViewIfNeeded();
  await expect(menu.getByRole('link', { name: 'Reported members' })).toBeInViewport();
});

test('the menu shuts once a row is chosen', async ({ adminPage }) => {
  await openBoard(adminPage, ROOMY);
  const menu = await openBoardModeratorMenu(adminPage);

  await menu.getByRole('link', { name: 'Who can attach' }).click();

  await expect(adminPage.getByRole('heading', { level: 2, name: 'Who can attach' })).toBeVisible();
  await expect(boardModeratorMenuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
  await expect(boardModeratorMenu(adminPage)).toBeHidden();
});

test('the menu shuts when the focus goes on past its last row, so it covers nothing in use', async ({
  adminPage,
}) => {
  await openBoard(adminPage, ROOMY);
  const menu = await openBoardModeratorMenu(adminPage);
  await menu.getByRole('link', { name: 'Reported members' }).focus();

  await adminPage.keyboard.press('Tab');

  await expect(adminPage.getByRole('searchbox', { name: 'Search topics' })).toBeFocused();
  await expect(boardModeratorMenuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
  await expect(boardModeratorMenu(adminPage)).toBeHidden();
});

for (const [how, open] of [
  [
    'Enter on its button',
    async (page: Page): Promise<void> => {
      await boardModeratorMenuButton(page).focus();
      await page.keyboard.press('Enter');
    },
  ],
  ['a press on its button', (page: Page): Promise<void> => boardModeratorMenuButton(page).click()],
] as const) {
  test(`opened by ${how}, the menu shuts on Escape from a row and the focus is back on the button`, async ({
    adminPage,
  }) => {
    await openBoard(adminPage, ROOMY);
    const menu = boardModeratorMenu(adminPage);
    await open(adminPage);
    await expect(menu).toBeVisible();
    await adminPage.keyboard.press('Tab');
    await expect(menu.getByRole('link', { name: /^Awaiting approval/ })).toBeFocused();

    await adminPage.keyboard.press('Escape');

    await expect(boardModeratorMenuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
    await expect(boardModeratorMenuButton(adminPage)).toBeFocused();
  });
}

test('a row chosen from the keyboard leaves the focus on the menu’s button, not on the row that went', async ({
  adminPage,
}) => {
  await openBoard(adminPage, ROOMY);
  const menu = await openBoardModeratorMenu(adminPage);
  await menu.getByRole('link', { name: 'Who can attach' }).focus();

  await adminPage.keyboard.press('Enter');

  await expect(adminPage.getByRole('heading', { level: 2, name: 'Who can attach' })).toBeVisible();
  await expect(boardModeratorMenuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
  await expect(boardModeratorMenuButton(adminPage)).toBeFocused();
});
