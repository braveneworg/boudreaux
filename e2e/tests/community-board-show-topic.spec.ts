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
  seedBoardTopic,
} from '../helpers/board';
import {
  BOARD_PHONE as PHONE,
  BOARD_ROOMY as ROOMY,
  BOARD_TOPIC_FADE_IN as FADE_IN,
  BOARD_TOPIC_FADE_OUT as FADE_OUT,
  boardHideTopicButton,
  boardMessageScroller,
  boardMessagesScrolledTo,
  boardShowTopicButton,
  boardShownTopic,
  boardTopicFades,
  hideBoardTopic,
  openBoardTopicAtNewest,
  recordBoardTopicFades,
} from '../helpers/board-topic-pane';
import { database } from '../helpers/e2e-database';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * An open topic is over its messages as it opens, Hide topic takes it away
 * and Show topic brings it back, without the list moving. Where the topic
 * is drawn and what fades are the browser's, so they are proved here and
 * not in a unit spec, whose page lays nothing out. What the reader's scroll
 * does to it is in `community-board-topic-shown-first.spec.ts`, and how the
 * topic in the list scrolls away in
 * `community-board-topic-scrolls-away.spec.ts`.
 *
 * Every test only reads the seeded topics, so they may share them.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E shown topic ${STAMP}`;
const WORDY_TITLE = `E2E wordy topic ${STAMP}`;
const MESSAGE_COUNT = 16;
const NEWEST = `Line ${MESSAGE_COUNT}, run ${STAMP}.`;

/** A window whose list is shorter than a topic with a lot to say. */
const SHORT = { width: 1024, height: 600 };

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

test('as a topic opens it fades in over its messages, at the top of a list that is at its newest one', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const list = boardMessageScroller(userPage);
  const shown = boardShownTopic(userPage);

  await expect(shown.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
  await expect(shown.getByText('Seeded by an end-to-end spec.')).toBeVisible();
  // The reader did not ask for it: the focus is not taken from them.
  await expect(shown).not.toBeFocused();
  // The topic in the list is out of reach, so a reader meets it once.
  await expect(list.locator('[inert]')).toHaveCount(1);
  await expect(boardShowTopicButton(userPage)).toHaveCount(0);
  // And it has not begun to go: nothing the page did as it opened sent it away.
  expect(await boardTopicFades(userPage)).toEqual([FADE_IN]);
  const [messages, over, newest] = await edgesOfAll([
    list,
    shown,
    boardMessageRow(userPage, NEWEST),
  ]);
  expect([over.top, over.left, over.right]).toEqual([messages.top, messages.left, messages.right]);
  expect(over.bottom).toBeLessThan(messages.bottom);
  expect(newest.top).toBeGreaterThanOrEqual(over.bottom);
});

test('Hide topic fades the topic out and Show topic fades it back in, without the list moving', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const startedAt = await boardMessagesScrolledTo(userPage);
  const list = boardMessageScroller(userPage);
  const button = boardShowTopicButton(userPage);
  const shown = boardShownTopic(userPage);
  const hide = boardHideTopicButton(userPage);

  await test.step('Hide topic is small, at the foot of the topic', async () => {
    const [over, foot] = await edgesOfAll([shown, hide]);

    expect(over.bottom - foot.bottom).toBeLessThan(12);
    expect(foot.bottom - foot.top).toBeLessThan(32);
  });

  await test.step('hidden, it fades out and the messages are behind it as they were', async () => {
    await hide.click();

    await expect(shown).toBeHidden();
    await expect(button).toBeFocused();
    await expect(list.locator('[inert]')).toHaveCount(0);
    expect(await boardTopicFades(userPage)).toEqual([FADE_IN, FADE_OUT]);
    expect(await boardMessagesScrolledTo(userPage)).toBe(startedAt);
  });

  await test.step('Show topic brings it back at the top of the list, with the focus in it', async () => {
    await button.click();

    await expect(shown.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
    await expect(shown).toBeFocused();
    await expect(button).toBeHidden();
    await expect(list.locator('[inert]')).toHaveCount(1);
    expect(await boardTopicFades(userPage)).toEqual([FADE_IN, FADE_OUT, FADE_IN]);
    expect(await boardMessagesScrolledTo(userPage)).toBe(startedAt);
    const [messages, over] = await edgesOfAll([list, shown]);
    expect(over.top).toBe(messages.top);
  });
});

test('a reader who asked for less motion has the topic shown, hidden and shown again with no fade', async ({
  userPage,
}) => {
  await userPage.emulateMedia({ reducedMotion: 'reduce' });
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const shown = boardShownTopic(userPage);

  await hideBoardTopic(userPage);
  await boardShowTopicButton(userPage).click();

  await expect(shown).toBeVisible();
  expect(await boardTopicFades(userPage)).toEqual([]);
});

test('from the keyboard, Enter on Hide topic hides the topic, Enter on Show topic shows it and Escape hides it', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const button = boardShowTopicButton(userPage);
  const shown = boardShownTopic(userPage);
  await boardHideTopicButton(userPage).focus();

  await userPage.keyboard.press('Enter');
  await expect(shown).toHaveCount(0);
  await expect(button).toBeFocused();
  await userPage.keyboard.press('Enter');
  await expect(shown).toBeFocused();
  await userPage.keyboard.press('Escape');

  await expect(shown).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('where one column fits, the shown topic starts under the bar with the way back, and Show topic is in that bar', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: PHONE, topicId, newest: NEWEST });
  const wayBack = boardMessageScroller(userPage).getByRole('link', { name: 'Back to topics' });
  const bar = wayBack.locator('..');
  const button = boardShowTopicButton(userPage);

  await test.step('the shown topic starts under the bar, which keeps the way back', async () => {
    const [around, over] = await edgesOfAll([bar, boardShownTopic(userPage)]);

    expect(over.top).toBe(around.bottom);
    await expect(wayBack).toBeInViewport();
  });

  await test.step('hidden, its button is inside the bar, beside the topic’s name and over no message', async () => {
    await hideBoardTopic(userPage);

    const [around, inside, name] = await edgesOfAll([bar, button, bar.getByText(TITLE)]);
    expect(inside.top).toBeGreaterThan(around.top);
    expect(inside.bottom).toBeLessThan(around.bottom);
    expect(name.right).toBeLessThanOrEqual(inside.left);
  });
});

test('a topic with more to it than the list is tall scrolls inside under the wheel, Hide topic in reach', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await userPage.setViewportSize(SHORT);
  await gotoBoard(userPage, boardTopicPath(wordyTopicId));
  const list = boardMessageScroller(userPage);
  const shown = boardShownTopic(userPage);
  const inside = shown.locator(':scope > div').first();

  const [messages, over, hide] = await edgesOfAll([list, shown, boardHideTopicButton(userPage)]);
  expect(over.bottom).toBeLessThanOrEqual(messages.bottom);
  expect(hide.bottom).toBeLessThanOrEqual(messages.bottom);
  expect(await inside.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);

  await inside.hover();
  await userPage.mouse.wheel(0, 120);

  await expect.poll(() => inside.evaluate((box) => box.scrollTop)).toBe(120);
  // It has not begun to go: the wheel was for what is in it.
  expect(await boardTopicFades(userPage)).toEqual([FADE_IN]);
});
