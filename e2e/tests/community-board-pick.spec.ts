/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_LONG_AGO,
  boardTopicLink,
  boardTopicPath,
  boardTopicStrips,
  deleteBoardUsers,
  gotoBoard,
  seedBoardTopic,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * Pressing a tag or a category on the message board: the list shows the
 * topics that share it and no other, those that name the tag first ahead,
 * page after page until there are no more, and × brings every topic back.
 * With two columns the open topic stays open; with one, the list shows.
 */

const STAMP = randomUUID().slice(0, 8);
const TAG = `pick-${STAMP}`;
const OPEN_TITLE = `E2E names it second ${STAMP}`;
const UNTAGGED_TITLE = `E2E does not name it ${STAMP}`;
// With the open topic, two more than a page of the list.
const FIRST_NAMED = Array.from({ length: 21 }, (_, n) => `E2E names it first ${n + 1} ${STAMP}`);

let starter: StampedUser | undefined;
let openId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2epick${STAMP}`, name: 'E2E Picker' });
  const creatorId = starter.id;
  // Older than the open topic, and ahead of it all the same: they name the tag first.
  await database.createMany(
    'boardTopic',
    FIRST_NAMED.map((title, index) => ({
      creatorId,
      title,
      description: '',
      category: 'INSTRUMENTS',
      tags: [TAG, 'later'],
      accent: 'cyan',
      createdAt: new Date(BOARD_LONG_AGO.getTime() - (index + 1) * 60_000),
    }))
  );
  openId = await seedBoardTopic({
    creatorId,
    title: OPEN_TITLE,
    category: 'ZINES_AND_PRINT',
    tags: ['earlier', TAG],
    messages: [{ authorId: creatorId, text: `First words, run ${STAMP}.` }],
  });
  await seedBoardTopic({ creatorId, title: UNTAGGED_TITLE, messages: [] });
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

const heading = (page: Page) => page.getByRole('heading', { level: 2, name: OPEN_TITLE });

/** The tag's chip in the open topic, not the one in the topic's strip. */
const pressTagInTopic = async (page: Page): Promise<void> => {
  await page
    .getByRole('region', { name: 'Messages' })
    .getByRole('link', { name: `#${TAG}, show its topics` })
    .click();
};

test('a tag lists its topics in order to the last, beside the open topic', async ({ page }) => {
  await gotoBoard(page, boardTopicPath(openId));
  await pressTagInTopic(page);

  await test.step('those that name it first come first, the newest ahead', async () => {
    await expect(boardTopicStrips(page).first()).toContainText(FIRST_NAMED[0]);
    await expect(boardTopicStrips(page).nth(1)).toContainText(FIRST_NAMED[1]);
    await expect(page.getByRole('group', { name: `Showing only #${TAG}` })).toBeFocused();
    await expect(heading(page)).toBeVisible();
  });

  await test.step('scrolling loads the rest, and ends with the one that names it second', async () => {
    await expect(async () => {
      await boardTopicStrips(page).last().scrollIntoViewIfNeeded();
      await expect(boardTopicStrips(page)).toHaveCount(FIRST_NAMED.length + 1, { timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await expect(boardTopicStrips(page).last()).toContainText(OPEN_TITLE);
    await expect(boardTopicLink(page, UNTAGGED_TITLE)).toHaveCount(0);
  });

  await test.step('× brings every topic back, and its order with them', async () => {
    await page.getByRole('link', { name: `#${TAG}, show every topic again` }).click();

    await expect(page.getByRole('navigation', { name: 'Sort topics' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search topics' }).fill(UNTAGGED_TITLE);
    await expect(boardTopicLink(page, UNTAGGED_TITLE)).toBeVisible();
    await expect(heading(page)).toBeVisible();
  });
});

test('a category in the list shows its topics alone, and its address opens them', async ({
  page,
}) => {
  await gotoBoard(page, `/community?tag=${TAG}`);
  await page.getByRole('searchbox', { name: 'Search topics' }).fill(OPEN_TITLE);
  await expect(boardTopicStrips(page)).toHaveCount(1);
  await boardTopicStrips(page)
    .getByRole('link', { name: 'Zines & Print, show its topics' })
    .click();

  await expect(page).toHaveURL(/\?category=zines_and_print$/);
  await expect(
    page.getByRole('link', { name: 'Zines & Print, show every topic again' })
  ).toBeVisible();

  await gotoBoard(page, '/community?category=zines_and_print');
  await expect(boardTopicLink(page, OPEN_TITLE)).toBeVisible();
  await expect(boardTopicStrips(page).filter({ hasNotText: 'Zines & Print' })).toHaveCount(0);
});

test('on a phone a tag leads from its topic to the list, which stays narrowed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoBoard(page, boardTopicPath(openId));
  const picked = page.getByRole('link', { name: `#${TAG}, show every topic again` });

  await pressTagInTopic(page);
  await expect(picked).toBeVisible();
  await expect(heading(page)).toBeHidden();

  await boardTopicLink(page, FIRST_NAMED[0]).click();
  await expect(page.getByRole('heading', { level: 2, name: FIRST_NAMED[0] })).toBeVisible();
  await expect(picked).toBeHidden();

  await page.getByRole('link', { name: 'Back to topics' }).click();
  await expect(picked).toBeVisible();
  await expect(boardTopicStrips(page).first()).toContainText(FIRST_NAMED[0]);
});
