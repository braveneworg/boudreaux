/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessages,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

const STAMP = randomUUID().slice(0, 8);
/** A word no other row holds, so the search finds this run's message alone. */
const WORD = `zq${STAMP}`;
const OPEN_TITLE = `E2E search from here ${STAMP}`;
const FOUND_TITLE = `E2E search finds this ${STAMP}`;
const FOUND_LINE = `The ${WORD} pressing sold out in a day.`;

/** The smallest phone the board is laid out for. */
const PHONE = { width: 320, height: 568 };
/** How near the top of the screen the dialog is pinned, at most. */
const TOP_MOST = 24;

/** Longer than the first wait before a refused query is asked again. */
const RETRY_WOULD_COME_MS = 2500;

let member: StampedUser | undefined;
let openTopicId = '';
let foundTopicId = '';

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2efind${STAMP}`, name: 'E2E Member' });
  const authorId = member.id;
  openTopicId = await seedBoardTopic({
    creatorId: authorId,
    title: OPEN_TITLE,
    messages: [{ authorId, text: `Nothing to find here, run ${STAMP}.` }],
  });
  foundTopicId = await seedBoardTopic({
    creatorId: authorId,
    title: FOUND_TITLE,
    messages: [{ authorId, text: FOUND_LINE }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

test('a phone searches from the icon, sees the match, and opens its topic', async ({ page }) => {
  // Sized before the page loads: the buttons transition, and a box read
  // straight after a resize is read part of the way through.
  await page.setViewportSize(PHONE);
  await gotoBoard(page, boardTopicPath(openTopicId));
  const opener = page.getByRole('button', { name: 'Search messages' });
  const dialog = page.getByRole('dialog', { name: 'Search' });
  const field = dialog.getByRole('searchbox', { name: 'Search messages' });

  await test.step('the header shows the icon, not the field', async () => {
    await expect(opener).toBeVisible();
    // The field is in the page and hidden by the stylesheet: pin that it is there.
    await expect(page.locator('header input[type="search"]')).toHaveCount(1);
    await expect(page.locator('header input[type="search"]')).toBeHidden();
  });

  await test.step('the icon opens the dialog near the top, inside the screen, ready to type', async () => {
    await opener.click();

    await expect(field).toBeFocused();
    await expect(dialog.getByRole('status')).toHaveText(
      'Search by topic, category, username, tag or text.'
    );
    const box = await dialog.evaluate((element) => {
      const { top, left, right } = element.getBoundingClientRect();
      return { top, left, right, overflows: element.scrollWidth > element.clientWidth };
    });
    expect(box.top).toBeLessThanOrEqual(TOP_MOST);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(PHONE.width);
    expect(box.overflows).toBe(false);
  });

  await test.step('typing searches without a press, and says what was found', async () => {
    await field.fill(WORD);

    await expect(dialog.getByRole('status')).toHaveText('1 match found');
    const match = dialog.getByRole('listitem');
    await expect(match).toHaveCount(1);
    await expect(match).toContainText(FOUND_TITLE);
    await expect(match).toContainText(`@${member?.username ?? ''}`);
    await expect(match.locator('mark')).toHaveText(WORD);
  });

  await test.step('the match opens its topic and the dialog goes', async () => {
    await dialog.getByRole('listitem').getByRole('link').click();

    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(({ searchParams }) => searchParams.get('topic') === foundTopicId);
    await expect(boardMessages(page).getByText(FOUND_LINE)).toBeVisible();
  });
});

test('the dialog says when nothing matches, and Escape returns to the icon', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await gotoBoard(page, boardTopicPath(openTopicId));
  const opener = page.getByRole('button', { name: 'Search messages' });
  const dialog = page.getByRole('dialog', { name: 'Search' });

  // Opened from the keyboard: Escape must come back to the same button.
  await opener.focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('searchbox').fill(`${WORD}nothing`);
  // Enter searches in the dialog and leaves the page where it is.
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('status')).toHaveText('No matches found');
  await expect(dialog.getByRole('listitem')).toHaveCount(0);
  await expect(page).toHaveURL(({ searchParams }) => !searchParams.has('view'));

  await page.keyboard.press('Escape');

  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('a refused search says to wait, and is not asked again', async ({ page }) => {
  let asked = 0;
  await page.route('**/api/board/messages/search?*', async (route) => {
    asked += 1;
    await route.fulfill({ status: 429, json: { error: 'Too many requests.' } });
  });
  await page.setViewportSize(PHONE);
  await gotoBoard(page, boardTopicPath(openTopicId));
  const dialog = page.getByRole('dialog', { name: 'Search' });

  await page.getByRole('button', { name: 'Search messages' }).click();
  await dialog.getByRole('searchbox').fill(WORD);

  await expect(dialog.getByRole('status')).toHaveText(
    'Too many searches. Wait a moment and try again.'
  );
  // The app's queries retry a refusal after a wait; this one must not.
  await page.waitForTimeout(RETRY_WOULD_COME_MS);
  expect(asked).toBe(1);
});

test('a wide screen keeps the field in the header and shows no icon', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoBoard(page, boardTopicPath(openTopicId));
  const opener = page.locator('header [data-slot="dialog-trigger"]');

  await expect(page.getByRole('searchbox', { name: 'Search messages' })).toBeVisible();
  await expect(opener).toHaveCount(1);
  await expect(opener).toBeHidden();
});
