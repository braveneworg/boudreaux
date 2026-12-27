/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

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

/**
 * The category of a topic: chosen from the long list a new topic is offered,
 * and read as General when the board no longer has it (ADR-0041).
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

for (const [where, size, heading, category] of [
  ['a wide screen', null, 'Sound', 'Folk Punk'],
  // The last of the list, which a phone has to scroll to.
  ['a phone', PHONE, 'Talk', 'Radio & Charts'],
] as const) {
  test(`on ${where} a new topic takes a category from under its heading`, async ({ browser }) => {
    const title = `E2E sorted on ${where} ${STAMP}`;
    const page = await openBoardPageAs(browser, member);
    if (size !== null) {
      await page.setViewportSize(size);
    }
    await gotoBoard(page);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Start a topic' });
    await dialog.getByLabel('Title').fill(title);

    await dialog.getByRole('combobox', { name: 'Category' }).click();
    await page
      .getByRole('group', { name: heading })
      .getByRole('option', { name: category, exact: true })
      .click();
    await expect(dialog.getByRole('combobox', { name: 'Category' })).toHaveText(category);
    await dialog.getByRole('button', { name: 'Create topic' }).click();

    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    await expect(
      page.getByRole('link', { name: `${category}, show its topics` }).first()
    ).toBeVisible();
  });
}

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
