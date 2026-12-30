/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { BOARD_CATEGORY_PAGE_SIZE } from '@/lib/constants/board';
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_LONG_AGO,
  boardTopicLink,
  boardTopicStrips,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The category of a topic: found by a search or by scrolling the long list
 * a new topic is offered, a page of it at a time, and read as General when
 * the board no longer has it (ADR-0041).
 */

const STAMP = randomUUID().slice(0, 8);
const OLD_TITLE = `E2E older than its category ${STAMP}`;
const PHONE = { width: 375, height: 667 };

let member: StampedUser | undefined;

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2ecat${STAMP}`, name: 'E2E Sorter' });
  await database.create('boardTopic', {
    creatorId: member.id,
    title: OLD_TITLE,
    description: '',
    category: 'RECORDS',
    tags: [],
    accent: 'pink',
    createdAt: BOARD_LONG_AGO,
  });
});

test.afterAll(async () => {
  // Deleting a user takes their topics with it.
  await deleteBoardUsers([member]);
});

/** Opens the dialog that starts a topic, gives the topic a title, and answers with the dialog. */
const openTopicDialog = async (page: Page, title: string): Promise<Locator> => {
  await gotoBoard(page);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Start a topic' });
  await dialog.getByLabel('Title').fill(title);

  return dialog;
};

/**
 * Waits until the page has drawn a frame. A browser reads where a list's
 * end is once a frame, so a key that is to be seen at rest is followed by
 * one, as a hand's keys are by many.
 */
const waitForDrawnFrame = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );

/** Creates the topic, and waits for it to be open under the category it was given. */
const createAndExpectUnder = async (page: Page, title: string, category: string): Promise<void> => {
  await page.getByRole('button', { name: 'Create topic' }).click();

  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  await expect(
    page.getByRole('link', { name: `${category}, show its topics` }).first()
  ).toBeVisible();
};

test('a new topic takes the category a typed term finds', async ({ browser }) => {
  const title = `E2E sorted by a search ${STAMP}`;
  const page = await openBoardPageAs(browser, member);
  const dialog = await openTopicDialog(page, title);
  const button = dialog.getByRole('combobox', { name: 'Category' });

  await button.click();
  await expect(page.getByRole('combobox', { name: 'Search categories' })).toBeFocused();
  await page.keyboard.type('folk');
  await expect(page.getByRole('group', { name: 'Sound' }).getByRole('option')).toHaveText([
    'Folk Punk',
  ]);
  await page.keyboard.press('Enter');

  // The list hands the keyboard back to its button once it is gone.
  await expect(button).toBeFocused();
  await expect(button).toHaveText('Folk Punk');
  await createAndExpectUnder(page, title, 'Folk Punk');
});

test('on a phone a new topic takes the last category, which the list is scrolled to', async ({
  browser,
}) => {
  const title = `E2E sorted on a phone ${STAMP}`;
  const page = await openBoardPageAs(browser, member);
  await page.setViewportSize(PHONE);
  const dialog = await openTopicDialog(page, title);
  const button = dialog.getByRole('combobox', { name: 'Category' });
  const last = page
    .getByRole('group', { name: 'Talk' })
    .getByRole('option', { name: 'Radio & Charts', exact: true });

  await button.click();
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option')).toHaveCount(BOARD_CATEGORY_PAGE_SIZE);
  // A wheel over the list, as a hand turns it: each turn that reaches the
  // end brings the next page, until the last category is in it.
  await list.hover();
  await expect(async () => {
    await page.mouse.wheel(0, 600);
    await expect(last).toBeVisible({ timeout: 750 });
  }).toPass({ timeout: 15_000 });
  await last.click();

  await expect(button).toBeFocused();
  await expect(button).toHaveText('Radio & Charts');
  await createAndExpectUnder(page, title, 'Radio & Charts');
});

test('a new topic takes the last category, which the keyboard reaches', async ({ browser }) => {
  const title = `E2E sorted by the keyboard ${STAMP}`;
  const page = await openBoardPageAs(browser, member);
  const dialog = await openTopicDialog(page, title);
  const button = dialog.getByRole('combobox', { name: 'Category' });
  const options = page.getByRole('listbox').getByRole('option');

  await button.click();
  await expect(options).toHaveCount(BOARD_CATEGORY_PAGE_SIZE);
  // The keys start on the first category. Walked down to the last one
  // listed, they have reached the list's end, which brings a page more.
  // They rest on each category for a frame: two categories before the
  // last, the list's end only touches the edge of what shows, and keys
  // sent faster than frames never show the page that.
  for (let pressed = 1; pressed < BOARD_CATEGORY_PAGE_SIZE; pressed += 1) {
    await page.keyboard.press('ArrowDown');
    await waitForDrawnFrame(page);
  }
  await expect(options).toHaveCount(BOARD_CATEGORY_PAGE_SIZE * 2);
  // End goes to the last category there is, not the last one listed.
  await page.keyboard.press('End');
  await expect(options).toHaveCount(BOARD_CATEGORIES.length);
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(button).toBeFocused();
  await expect(button).toHaveText('Radio & Charts');

  // Opened again, the list is at the category the topic has, with the keys on it.
  await button.click();
  await expect(options.last()).toBeInViewport();
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(button).toBeFocused();
  await expect(button).toHaveText('Radio & Charts');
  await createAndExpectUnder(page, title, 'Radio & Charts');
});

test('a topic of a category the board no longer has is listed under General', async ({ page }) => {
  await gotoBoard(page);
  await page.getByRole('searchbox', { name: 'Search topics' }).fill(OLD_TITLE);
  await expect(boardTopicStrips(page)).toHaveCount(1);
  await boardTopicStrips(page).getByRole('link', { name: 'General, show its topics' }).click();

  await expect(page).toHaveURL(/\?category=general$/);
  await expect(boardTopicLink(page, OLD_TITLE)).toBeVisible();

  // An address with the category it had leads there too.
  await gotoBoard(page, '/community?category=records');
  await expect(page.getByRole('link', { name: 'General, show every topic again' })).toBeVisible();
});
