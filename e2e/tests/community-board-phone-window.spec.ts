/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect, test } from '../fixtures/base.fixture';
import { gotoBoard } from '../helpers/board';
import { edgesOfAll } from '../helpers/layout-edges';

import type { Locator, Page } from '@playwright/test';

/**
 * On a phone (below `md`) the board fills the window under the site's
 * header, and the site's footer is under the board: the page scrolls by the
 * footer's height and no further. Nothing else may add to the page: a body
 * taller than what it holds would put a strip of its own colour between the
 * board and the footer.
 *
 * iOS Safari shows the page past the window's bottom edge under its
 * toolbar. Where the page has ended it shows the page's own colour, so on a
 * phone that is the footer's background colour and not white.
 *
 * No browser here folds a toolbar, so these cannot see the board keep its
 * height while Safari's toolbar folds; `board-frame.tsx` says how it does.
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
/** What an element with no background of its own reports. */
const NO_BACKGROUND = 'rgba(0, 0, 0, 0)';

/** The site's footer, a child of the body; the board's bar is a footer too, inside main. */
const siteFooter = (page: Page): Locator => page.locator('body > footer');
/** The board: its panels and the bar under them. */
const board = (page: Page): Locator => page.locator('[data-board]');
/** The bar under the board, which tells a reader without an account to sign in. */
const composerBar = (page: Page): Locator =>
  page.locator('main footer').filter({ hasText: 'Sign in to take part on the board.' });
/** The white sheet the board lies on, which the page's layout draws. */
const boardSheet = (page: Page): Locator => page.locator('[data-board-page]');

const pageHeight = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollHeight);
/** The page's height and the site footer's, read in one frame. */
const pageAndFooterHeights = (page: Page): Promise<{ whole: number; footer: number }> =>
  siteFooter(page).evaluate((element) => ({
    whole: document.documentElement.scrollHeight,
    footer: element.getBoundingClientRect().height,
  }));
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

test('on a phone, the topic list ends where the window does, with the site footer under it', async ({
  page,
}) => {
  await openBoard(page, PHONE, '/community');
  await expect(page.getByRole('heading', { name: 'Topics' })).toBeVisible();

  const [boardEdges, footer] = await edgesOfAll([board(page), siteFooter(page)]);

  expect(Math.abs(boardEdges.bottom - PHONE.height)).toBeLessThanOrEqual(ROUNDING);
  expect(Math.abs(footer.top - boardEdges.bottom)).toBeLessThanOrEqual(ROUNDING);
});

test('on a phone, the bar under an open view ends where the window does, with the site footer under it', async ({
  page,
}) => {
  await openBoard(page, PHONE, A_VIEW);

  const [bar, footer] = await edgesOfAll([composerBar(page), siteFooter(page)]);

  expect(Math.abs(bar.bottom - PHONE.height)).toBeLessThanOrEqual(ROUNDING);
  expect(Math.abs(footer.top - bar.bottom)).toBeLessThanOrEqual(ROUNDING);
});

test('on a phone, the page is one site footer taller than the window', async ({ page }) => {
  await openBoard(page, PHONE, A_VIEW);

  await expect(siteFooter(page)).toBeVisible();

  const { whole, footer } = await pageAndFooterHeights(page);

  expect(footer).toBeGreaterThan(0);
  expect(Math.abs(whole - (PHONE.height + footer))).toBeLessThanOrEqual(ROUNDING);
});

test('on a phone, the page behind the board is the background colour of the site footer', async ({
  page,
}) => {
  await openBoard(page, PHONE, A_VIEW);
  await expect(siteFooter(page)).toBeVisible();

  expect(await backgroundOf(page.locator('body'))).toBe(await backgroundOf(siteFooter(page)));
});

test('on a phone, the board lies on a sheet of its own colour, not the page’s behind it', async ({
  page,
}) => {
  await openBoard(page, PHONE, '/community');
  await expect(boardSheet(page)).toBeVisible();

  const sheet = await backgroundOf(boardSheet(page));

  expect(sheet).not.toBe(NO_BACKGROUND);
  expect(sheet).not.toBe(await backgroundOf(page.locator('body')));
});

test('where two columns fit, the site footer is under the board and the page is not its colour', async ({
  page,
}) => {
  await openBoard(page, TWO_COLUMNS, A_VIEW);
  await expect(composerBar(page)).toBeVisible();

  await expect(siteFooter(page)).toBeVisible();
  expect(await pageHeight(page)).toBeGreaterThan(TWO_COLUMNS.height);
  expect(await backgroundOf(page.locator('body'))).not.toBe(await backgroundOf(siteFooter(page)));
});
