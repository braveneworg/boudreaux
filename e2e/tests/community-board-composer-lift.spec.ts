/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessageRow,
  boardTopicPath,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The composer on a desktop: it lifts over the messages while it is written
 * in, sits just above the last of them, is dragged by its tape, and goes
 * back to its bar. No DOM the unit specs run on can lay a page out, so
 * where things are is measured here and when they move is not.
 *
 * Every page asks for less motion, so nothing is measured on its way.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E lifted ${STAMP}`;
const LAST_LINE = `The last word, run ${STAMP}.`;
const POSTED_LINE = `Written up here, run ${STAMP}.`;
const ARRIVED_LINE = `And another thing, run ${STAMP}.`;

const DESKTOP = { width: 1440, height: 900 };
const LAPTOP = { width: 1280, height: 720 };

let reader: StampedUser | undefined;
let other: StampedUser | undefined;
let topicId = '';

const field = (page: Page): Locator =>
  page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` });
const composer = (page: Page): Locator => page.locator('[data-board-composer]');
const handle = (page: Page): Locator => page.getByRole('button', { name: 'Move the message box' });

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const edgesOf = (element: Locator): Promise<Edges> =>
  element.evaluate((node) => {
    const { left, top, right, bottom } = node.getBoundingClientRect();

    return { left, top, right, bottom };
  });

const openBoard = async (page: Page, size = DESKTOP): Promise<void> => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(size);
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(boardMessageRow(page, LAST_LINE)).toBeInViewport();
};

test.beforeAll(async () => {
  reader = await createStampedUser({ handle: `e2eliftread${STAMP}`, name: 'E2E Reader' });
  other = await createStampedUser({ handle: `e2eliftother${STAMP}`, name: 'E2E Other' });
  const authorId = other.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: TOPIC_TITLE,
    messages: [
      // More than the thirty read at a time: each new message pushes the oldest off the list.
      ...Array.from({ length: 35 }, (_, index) => ({
        authorId,
        text: `Line ${index + 1}, run ${STAMP}.`,
      })),
      { authorId, text: LAST_LINE },
    ],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([reader, other]);
});

for (const [name, size] of [
  ['desktop', DESKTOP],
  ['laptop', LAPTOP],
] as const) {
  test(`on a ${name}, it lifts to just above the last message and grows`, async ({ browser }) => {
    const page = await openBoardPageAs(browser, reader);
    await openBoard(page, size);
    const docked = await edgesOf(field(page));

    await field(page).click();
    await expect(composer(page)).toHaveAttribute('data-board-composer', 'lifted');

    const lifted = await edgesOf(composer(page));
    const last = await edgesOf(boardMessageRow(page, LAST_LINE));
    const writing = await edgesOf(field(page));
    expect(lifted.bottom).toBeLessThanOrEqual(last.top);
    expect(last.top - lifted.bottom).toBeLessThan(40);
    expect(writing.bottom - writing.top).toBeGreaterThan(2 * (docked.bottom - docked.top));
    await expect(field(page)).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(composer(page)).toHaveAttribute('data-board-composer', 'docked');
    expect(await edgesOf(field(page))).toEqual(docked);

    await page.context().close();
  });
}

test('it is dragged by its tape, no further than the board, and stays there', async ({
  browser,
}) => {
  const page = await openBoardPageAs(browser, reader);
  await openBoard(page);
  await field(page).click();
  await expect(handle(page)).toBeVisible();
  const before = await edgesOf(composer(page));
  const grip = { x: (before.left + before.right) / 2, y: before.top + 10 };

  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x - 90, grip.y - 60, { steps: 4 });
  await expect
    .poll(async () => (await edgesOf(composer(page))).left)
    .toBeCloseTo(before.left - 90, 0);
  expect((await edgesOf(composer(page))).top).toBeCloseTo(before.top - 60, 0);

  await page.mouse.move(-500, -500, { steps: 4 });
  const board = await edgesOf(page.locator('[data-board-frame]'));
  await expect.poll(async () => (await edgesOf(composer(page))).left).toBeCloseTo(board.left, 0);
  expect((await edgesOf(composer(page))).top).toBeGreaterThanOrEqual(board.top);

  await page.mouse.up();
  await page.mouse.move(grip.x, grip.y);
  expect((await edgesOf(composer(page))).left).toBeCloseTo(board.left, 0);

  await page.context().close();
});

test('it goes back once the message is posted, and a new message is scrolled to', async ({
  browser,
}) => {
  const readerPage = await openBoardPageAs(browser, reader);
  const otherPage = await openBoardPageAs(browser, other);
  await openBoard(readerPage);
  await openBoard(otherPage);

  await writeInBoardEditor(readerPage, field(readerPage), POSTED_LINE);
  await expect(composer(readerPage)).toHaveAttribute('data-board-composer', 'lifted');
  await readerPage.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(boardMessageRow(readerPage, POSTED_LINE)).toBeInViewport();
  await expect(composer(readerPage)).toHaveAttribute('data-board-composer', 'docked');

  // The reader looks further up, and another member writes.
  await boardMessageRow(readerPage, `Line 20, run ${STAMP}.`).scrollIntoViewIfNeeded();
  await expect(boardMessageRow(readerPage, POSTED_LINE)).not.toBeInViewport();
  await writeInBoardEditor(otherPage, field(otherPage), ARRIVED_LINE);
  await otherPage.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(boardMessageRow(readerPage, ARRIVED_LINE)).toBeInViewport({ timeout: 20_000 });

  await readerPage.context().close();
  await otherPage.context().close();
});
