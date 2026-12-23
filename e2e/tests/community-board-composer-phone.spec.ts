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

import type { Edges } from '../helpers/layout-edges';
import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The composer on the smallest phone the board is built for: Send sits
 * beside the button that attaches, so the field's own line and one line of
 * controls are all it takes from the messages.
 *
 * Every member is a stamped user of this run: a leave to attach and a
 * draft are state no other spec may see on a seeded user.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E phone composer ${STAMP}`;
const LIMITS = 'Video up to 500 MB. Audio up to 50 MB.';
// No space to break at, and wider than the row: the name that would run under Send.
const LONG_FILE_NAME = `${'soundcheck'.repeat(6)}${STAMP}.mp3`;

/** An iPhone SE of the first generation. */
const PHONE = { width: 320, height: 568 };
/** The height of the board's small buttons, which Send takes on a phone. */
const SMALL_BUTTON_HEIGHT = 34;
/** The space the composer leaves between the field and the row under it. */
const ROW_GAP = 8;
/** The least space between Send and what shares its row. */
const BUTTON_GAP = 12;
/**
 * The most the composer may take of the screen's 568px. With Send on a line
 * of its own and the limits on two, it took 262.
 */
const COMPOSER_MAX_HEIGHT = 200;
/** How far rounding may put two edges apart. */
const ROUNDING = 1;

let attaching: StampedUser | undefined;
let holding: StampedUser | undefined;
let writing: StampedUser | undefined;
let topicId = '';

const sendButton = (page: Page): Locator => page.getByRole('button', { name: 'Send', exact: true });
const attachButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Attach video or audio' });
/** The composer: the page has a footer of its own, and this is the one with the field. */
const composer = (page: Page): Locator =>
  page.locator('footer').filter({ has: page.getByRole('textbox') });
/** The field with its toolbar, as the box drawn around both. */
const fieldBox = (page: Page): Locator =>
  composer(page)
    .locator('div')
    .filter({ has: page.getByRole('textbox') })
    .nth(1);

const openComposer = async (page: Page): Promise<void> => {
  await page.setViewportSize(PHONE);
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
  await expect(sendButton(page)).toBeVisible();
};

/** Send is the small button, at the right end of the row under the field. */
const expectSendInPlace = (field: Edges, send: Edges): void => {
  expect(send.top - field.bottom).toBeCloseTo(ROW_GAP, 0);
  expect(send.bottom - send.top).toBeCloseTo(SMALL_BUTTON_HEIGHT, 0);
  expect(Math.abs(send.right - field.right)).toBeLessThanOrEqual(ROUNDING);
};

const expectNoSidewaysScroll = async (page: Page): Promise<void> => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
};

test.beforeAll(async () => {
  attaching = await createStampedUser({ handle: `e2ephoneatt${STAMP}`, name: 'E2E Attaching' });
  holding = await createStampedUser({ handle: `e2ephonehol${STAMP}`, name: 'E2E Holding' });
  writing = await createStampedUser({ handle: `e2ephonewri${STAMP}`, name: 'E2E Writing' });
  for (const { id } of [attaching, holding]) {
    await database.create('boardMember', {
      userId: id,
      attachAllowedAt: new Date(),
      attachAllowedBy: id,
    });
  }
  // A draft whose re-encode is done: it goes with the member's next message.
  await database.create('boardAttachment', {
    authorId: holding.id,
    kind: 'AUDIO',
    fileName: LONG_FILE_NAME,
    uploadKey: `e2e/phone-composer/${STAMP}/upload`,
    uploadBytes: 9,
    uploadType: 'audio/mpeg',
    copyKey: `e2e/phone-composer/${STAMP}/copy.mp3`,
    reencodeStatus: 'succeeded',
  });
  topicId = await seedBoardTopic({
    creatorId: writing.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: writing.id, text: `Anyone trading flexis, run ${STAMP}?` }],
  });
});

test.afterAll(async () => {
  // Deleting a user takes their attachments with it.
  await deleteBoardUsers([attaching, holding, writing]);
});

test('on a phone, Send sits to the right of the button that attaches', async ({ browser }) => {
  const page = await openBoardPageAs(browser, attaching);
  await openComposer(page);
  await expect(attachButton(page)).toBeEnabled();

  const [field, send, attach, limits, whole] = await edgesOfAll([
    fieldBox(page),
    sendButton(page),
    attachButton(page),
    page.getByText(LIMITS),
    composer(page),
  ]);

  // One row of controls under the field: the two buttons start level.
  expectSendInPlace(field, send);
  expect(Math.abs(send.top - attach.top)).toBeLessThanOrEqual(ROUNDING);
  expect(send.left - attach.right).toBeGreaterThanOrEqual(BUTTON_GAP);
  // The limits have one line of their own, under both buttons, from the left edge.
  expect(limits.top).toBeGreaterThanOrEqual(Math.max(attach.bottom, send.bottom));
  expect(Math.abs(limits.left - attach.left)).toBeLessThanOrEqual(ROUNDING);
  expect(limits.bottom - limits.top).toBeLessThan(SMALL_BUTTON_HEIGHT);
  expect(whole.bottom - whole.top).toBeLessThan(COMPOSER_MAX_HEIGHT);
  await expectNoSidewaysScroll(page);

  await page.context().close();
});

test('on a phone, a waiting file keeps clear of Send, which stays where it was', async ({
  browser,
}) => {
  const page = await openBoardPageAs(browser, holding);
  await openComposer(page);
  const waiting = page.getByText(`${LONG_FILE_NAME} will be posted with your next message.`);
  const remove = page.getByRole('button', { name: `Remove ${LONG_FILE_NAME}` });

  const [field, send, status, removing] = await edgesOfAll([
    fieldBox(page),
    sendButton(page),
    waiting,
    remove,
  ]);

  expectSendInPlace(field, send);
  expect(status.top).toBeGreaterThanOrEqual(field.bottom);
  expect(send.left - status.right).toBeGreaterThanOrEqual(BUTTON_GAP);
  expect(send.left - removing.right).toBeGreaterThanOrEqual(BUTTON_GAP);
  await expectNoSidewaysScroll(page);

  await page.context().close();
});

test('on a phone, a member who cannot attach has Send alone on the right', async ({ browser }) => {
  const page = await openBoardPageAs(browser, writing);
  await openComposer(page);
  // The same locator finds the button in the first test: here there is none to find.
  await expect(attachButton(page)).toHaveCount(0);

  const [field, send] = await edgesOfAll([fieldBox(page), sendButton(page)]);

  expectSendInPlace(field, send);
  await expectNoSidewaysScroll(page);

  await page.context().close();
});
