/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Browser, Locator, Page } from '@playwright/test';

/**
 * How large a file can be, on a desktop: nothing under the message field
 * says it, and the button that attaches does while it is pointed at.
 *
 * The member is a stamped user of this run: a leave to attach is state no
 * other spec may see on a seeded user.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E attach limits ${STAMP}`;
const LIMITS = 'Video up to 500 MB. Audio up to 50 MB.';
const DESKTOP = { width: 1280, height: 800 };
/** The room the composer's bar leaves under what it holds. */
const BAR_BOTTOM_PADDING = 14;
/** How far rounding may put two edges apart. */
const ROUNDING = 1;

let member: StampedUser | undefined;
let topicId = '';

const attachButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Attach video or audio' });
const composer = (page: Page): Locator => page.locator('[data-board-composer]');
/** The composer's bar: the page has a footer of its own, and this is the one with the field. */
const bar = (page: Page): Locator =>
  page.locator('footer').filter({ has: page.getByRole('textbox') });
/** The field with its toolbar, as the box drawn around both. */
const fieldBox = (page: Page): Locator => bar(page).locator('[data-board-field-box]');
/** The words as they are drawn, which a screen reader is given a copy of. */
const tooltip = (page: Page): Locator => page.locator('[data-slot="tooltip-content"]');

/** The topic open on a desktop, by a member who can attach and has no file waiting. */
const openTopic = async (browser: Browser): Promise<Page> => {
  const page = await openBoardPageAs(browser, member);
  await page.setViewportSize(DESKTOP);
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(attachButton(page)).toBeEnabled();

  return page;
};

/** Point at the button, and wait for its words to come to rest: they are measured there. */
const pointAtAttach = async (page: Page): Promise<void> => {
  await attachButton(page).hover();
  await expect(page.getByRole('tooltip')).toHaveText(LIMITS);
  await expect(tooltip(page)).toBeVisible();
  await tooltip(page).evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished))
  );
};

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2elimits${STAMP}`, name: 'E2E Limits' });
  await database.create('boardMember', {
    userId: member.id,
    attachAllowedAt: new Date(),
    attachAllowedBy: member.id,
  });
  topicId = await seedBoardTopic({
    creatorId: member.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: member.id, text: `How big can a flexi rip be, run ${STAMP}?` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

test('the button that attaches says how large a file can be while it is pointed at', async ({
  browser,
}) => {
  const page = await openTopic(browser);
  // Nothing on the page says it until then.
  await expect(page.getByText(LIMITS)).toHaveCount(0);

  await pointAtAttach(page);

  const [field, attach, words, whole] = await edgesOfAll([
    fieldBox(page),
    attachButton(page),
    tooltip(page),
    bar(page),
  ]);
  // Over the button, clear of it, and whole in the window.
  expect(words.bottom).toBeLessThanOrEqual(attach.top + ROUNDING);
  expect(words.left).toBeGreaterThanOrEqual(0);
  expect(words.right).toBeLessThanOrEqual(DESKTOP.width);
  // No row under the field: its box is the last thing on the bar.
  expect(whole.bottom - field.bottom).toBeCloseTo(BAR_BOTTOM_PADDING, 0);

  // It goes when the pointer does. In steps, as a hand moves it: the page
  // learns that the pointer is off the button from where it goes next.
  await page.mouse.move(0, 0, { steps: 5 });
  await expect(tooltip(page)).toHaveCount(0);

  await page.context().close();
});

test('over the lifted composer, what the button says leaves the way to put the box back free', async ({
  browser,
}) => {
  const page = await openTopic(browser);
  const putBack = page.getByRole('button', { name: 'Put the message box back' });
  await page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` }).click();
  await expect(composer(page)).toHaveAttribute('data-board-composer', 'lifted');
  await expect(putBack).toBeVisible();

  await pointAtAttach(page);

  const [words, back] = await edgesOfAll([tooltip(page), putBack]);
  expect(words.right).toBeLessThanOrEqual(back.left);
  await putBack.click();
  await expect(composer(page)).not.toHaveAttribute('data-board-composer', 'lifted');

  await page.context().close();
});
