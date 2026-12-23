/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect, test } from '../fixtures/base.fixture';
import { gotoBoard } from '../helpers/board';
import { edgesOfAll } from '../helpers/layout-edges';

import type { Locator, Page } from '@playwright/test';

/**
 * On a phone (below `md`) the board is the whole page: the site's footer is
 * not under it, so the page itself has nowhere to scroll to. A page that
 * scrolls makes iOS Safari fold its toolbar away, the window grows, and the
 * board, which is as tall as the window, grew with it under the reader's
 * finger.
 *
 * Safari also shows the page past the window's bottom edge under its
 * toolbar. With nothing there it shows the page's own colour, so that is
 * the colour of what meets it: the tan of the bar under the board where the
 * bar shows, and the white of the board's sheet under the topic list.
 *
 * No browser here folds a toolbar, so these pin what made Safari fold its:
 * a page taller than the window.
 *
 * Every test reads without an account and writes nothing.
 */

const PHONE = { width: 390, height: 844 };
/** The narrowest window with the board's two columns. */
const TWO_COLUMNS = { width: 768, height: 1024 };
/** A view anyone may open: on a phone the bar under the board shows with it. */
const A_VIEW = '/community?view=announcements';
/** How far rounding may put two edges apart. */
const ROUNDING = 1;

/** The site's footer, a child of the body; the board's bar is a footer too, inside main. */
const siteFooter = (page: Page): Locator => page.locator('body > footer');
/** The bar under the board, which tells a reader without an account to sign in. */
const composerBar = (page: Page): Locator =>
  page.locator('main footer').filter({ hasText: 'Sign in to take part on the board.' });
/** The white sheet the board lies on, which the page's layout draws. */
const boardSheet = (page: Page): Locator => page.locator('[data-board-page]');

const pageHeight = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollHeight);
const backgroundOf = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => getComputedStyle(element).backgroundColor);

const openBoard = async (
  page: Page,
  size: { width: number; height: number },
  path: string
): Promise<void> => {
  await page.setViewportSize(size);
  await gotoBoard(page, path);
};

test('on a phone, the page with the topic list is as tall as the window', async ({ page }) => {
  await openBoard(page, PHONE, '/community');
  await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible();

  expect(await pageHeight(page)).toBe(PHONE.height);
});

test('on a phone, the bar under an open view ends where the window does', async ({ page }) => {
  await openBoard(page, PHONE, A_VIEW);

  const [bar] = await edgesOfAll([composerBar(page)]);

  expect(await pageHeight(page)).toBe(PHONE.height);
  expect(Math.abs(bar.bottom - PHONE.height)).toBeLessThanOrEqual(ROUNDING);
});

test('on a phone, the site footer is not under the board', async ({ page }) => {
  await openBoard(page, PHONE, A_VIEW);

  // In the page, and not shown: a footer that is missing would be hidden too.
  await expect(siteFooter(page)).toHaveCount(1);
  await expect(siteFooter(page)).toBeHidden();
});

test('on a phone, the page behind the board is the tan of the bar under it', async ({ page }) => {
  await openBoard(page, PHONE, A_VIEW);
  await expect(composerBar(page)).toBeVisible();

  expect(await backgroundOf(page.locator('body'))).toBe(await backgroundOf(composerBar(page)));
});

test('on a phone, the page behind the topic list is the white of the board’s sheet', async ({
  page,
}) => {
  await openBoard(page, PHONE, '/community');
  await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible();
  // In the page, and not shown: no bar meets the window's bottom edge here.
  await expect(composerBar(page)).toHaveCount(1);
  await expect(composerBar(page)).toBeHidden();

  expect(await backgroundOf(page.locator('body'))).toBe(await backgroundOf(boardSheet(page)));
});

test('where two columns fit, the site footer is under the board and the page is not tan', async ({
  page,
}) => {
  await openBoard(page, TWO_COLUMNS, A_VIEW);
  await expect(composerBar(page)).toBeVisible();

  await expect(siteFooter(page)).toBeVisible();
  expect(await pageHeight(page)).toBeGreaterThan(TWO_COLUMNS.height);
  expect(await backgroundOf(page.locator('body'))).not.toBe(await backgroundOf(composerBar(page)));
});
