/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import { boardTopicPath, deleteBoardUsers, gotoBoard, seedBoardTopic } from '../helpers/board';
import {
  boardMessageScroller,
  boardMessagesScrolledTo,
  boardShowTopicButton,
  boardShownTopic,
  boardTopicFades,
  openBoardTopicAtNewest,
  recordBoardTopicFades,
} from '../helpers/board-topic-pane';
import { database } from '../helpers/e2e-database';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * Show topic brings an open topic back over its messages without the list
 * moving, and Close topic takes it away again. Where the topic is drawn and
 * what fades are the browser's, so they are proved here and not in a unit
 * spec, whose page lays nothing out. How the topic scrolls away is in
 * `community-board-topic-scrolls-away.spec.ts`.
 *
 * Every test only reads the seeded topics, so they may share them.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E shown topic ${STAMP}`;
const WORDY_TITLE = `E2E wordy topic ${STAMP}`;
const MESSAGE_COUNT = 16;
const NEWEST = `Line ${MESSAGE_COUNT}, run ${STAMP}.`;

/** A window with two columns. */
const ROOMY = { width: 1440, height: 900 };
/** A window with one column, where a bar with the way back stays over the messages. */
const PHONE = { width: 390, height: 844 };
/** A window whose list is shorter than a topic with a lot to say. */
const SHORT = { width: 1024, height: 600 };

/** How long the topic takes to fade in and out, in milliseconds. */
const QUICK = 150;

let starter: StampedUser | undefined;
let topicId = '';
let wordyTopicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2eshown${STAMP}`, name: 'E2E Starter' });
  const authorId = starter.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: TITLE,
    messages: Array.from({ length: MESSAGE_COUNT }, (_, index) => ({
      authorId,
      text: `Line ${index + 1}, run ${STAMP}.`,
    })),
  });
  wordyTopicId = await seedBoardTopic({
    creatorId: authorId,
    title: WORDY_TITLE,
    messages: [{ authorId, text: `Under a lot of words, run ${STAMP}.` }],
  });
  await database.update(
    'boardTopic',
    { _id: wordyTopicId },
    { description: Array.from({ length: 120 }, () => `Words of run ${STAMP}.`).join(' ') }
  );
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

test('Show topic fades the topic in over the messages without the list moving, and Close topic fades it out', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const startedAt = await boardMessagesScrolledTo(userPage);
  const list = boardMessageScroller(userPage);
  const button = boardShowTopicButton(userPage);
  const shown = boardShownTopic(userPage);
  const close = shown.getByRole('button', { name: 'Close topic' });

  await test.step('the topic comes into view at the top of the list, which stays where it was', async () => {
    await button.click();

    await expect(shown.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
    await expect(shown.getByText('Seeded by an end-to-end spec.')).toBeVisible();
    await expect(shown).toBeFocused();
    await expect(button).toBeHidden();
    // The topic in the list is out of reach, so a reader meets it once.
    await expect(list.locator('[inert]')).toHaveCount(1);
    expect(await boardTopicFades(userPage)).toEqual([{ from: 0, to: 1, duration: QUICK }]);
    expect(await boardMessagesScrolledTo(userPage)).toBe(startedAt);
    const [messages, over] = await edgesOfAll([list, shown]);
    expect([over.top, over.left, over.right]).toEqual([
      messages.top,
      messages.left,
      messages.right,
    ]);
    expect(over.bottom).toBeLessThan(messages.bottom);
  });

  await test.step('Close topic is small, at its foot', async () => {
    const [over, foot] = await edgesOfAll([shown, close]);

    expect(over.bottom - foot.bottom).toBeLessThan(12);
    expect(foot.bottom - foot.top).toBeLessThan(32);
  });

  await test.step('closed, it fades out and the messages are behind it as they were', async () => {
    await close.click();

    await expect(shown).toBeHidden();
    await expect(button).toBeFocused();
    await expect(list.locator('[inert]')).toHaveCount(0);
    expect(await boardTopicFades(userPage)).toEqual([
      { from: 0, to: 1, duration: QUICK },
      { from: 1, to: 0, duration: QUICK },
    ]);
    expect(await boardMessagesScrolledTo(userPage)).toBe(startedAt);
  });
});

test('a reader who asked for less motion has the topic shown and closed with no fade', async ({
  userPage,
}) => {
  await userPage.emulateMedia({ reducedMotion: 'reduce' });
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const shown = boardShownTopic(userPage);

  await boardShowTopicButton(userPage).click();
  await expect(shown).toBeVisible();
  await shown.getByRole('button', { name: 'Close topic' }).click();

  await expect(shown).toBeHidden();
  expect(await boardTopicFades(userPage)).toEqual([]);
});

test('from the keyboard, Enter on Show topic shows the topic and Escape gives the focus back', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const button = boardShowTopicButton(userPage);
  const shown = boardShownTopic(userPage);
  await button.focus();

  await userPage.keyboard.press('Enter');
  await expect(shown).toBeFocused();
  await userPage.keyboard.press('Escape');

  await expect(shown).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('where one column fits, Show topic is in the bar with the way back, and the shown topic starts under it', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: PHONE, topicId, newest: NEWEST });
  const wayBack = boardMessageScroller(userPage).getByRole('link', { name: 'Back to topics' });
  const bar = wayBack.locator('..');
  const button = boardShowTopicButton(userPage);

  await test.step('the button is inside the bar, beside the topic’s name and over no message', async () => {
    const [around, inside, name] = await edgesOfAll([bar, button, bar.getByText(TITLE)]);

    expect(inside.top).toBeGreaterThan(around.top);
    expect(inside.bottom).toBeLessThan(around.bottom);
    expect(name.right).toBeLessThanOrEqual(inside.left);
  });

  await test.step('the shown topic starts under the bar, which keeps the way back', async () => {
    await button.click();

    const [around, over] = await edgesOfAll([bar, boardShownTopic(userPage)]);
    expect(over.top).toBe(around.bottom);
    await expect(wayBack).toBeInViewport();
  });
});

test('a topic with more to it than the list is tall scrolls inside, Close topic in reach', async ({
  userPage,
}) => {
  await userPage.setViewportSize(SHORT);
  await gotoBoard(userPage, boardTopicPath(wordyTopicId));
  const list = boardMessageScroller(userPage);
  // Out of sight first, so the button is over the messages.
  await list.evaluate((box) => box.scrollTo(0, box.scrollHeight));

  await boardShowTopicButton(userPage).click();

  const shown = boardShownTopic(userPage);
  const [messages, over, close] = await edgesOfAll([
    list,
    shown,
    shown.getByRole('button', { name: 'Close topic' }),
  ]);
  expect(over.bottom).toBeLessThanOrEqual(messages.bottom);
  expect(close.bottom).toBeLessThanOrEqual(messages.bottom);
  expect(
    await shown
      .locator(':scope > div')
      .first()
      .evaluate((box) => box.scrollHeight > box.clientHeight)
  ).toBe(true);
});
