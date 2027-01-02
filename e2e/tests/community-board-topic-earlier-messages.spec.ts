/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import { boardMessageRow, deleteBoardUsers, seedBoardTopic } from '../helpers/board';
import {
  BOARD_PHONE as PHONE,
  BOARD_ROOMY as ROOMY,
  boardMessageScroller,
  boardMessagesScrolledTo,
  boardShowTopicButton,
  boardShownTopic,
  boardTopicHeader,
  boardTopicInList,
  openBoardTopicAtNewest,
} from '../helpers/board-topic-pane';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * A topic with more messages than one read brings has its earlier ones
 * read as the reader scrolls up to them. The topic heads the first
 * message, so it is not in the list until that one is read: a reader who
 * scrolls up faster than the messages come meets the line that says they
 * are loading, and not the topic, which the messages would push away
 * again as they came. What is in sight at the top of a list is the
 * browser's, so it is proved here. The read is stopped until the reader is
 * at the top, however fast the server is.
 *
 * Both tests only read the seeded topic, so they share it.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E topic read in parts ${STAMP}`;
/** How many messages one read brings (`BOARD_MESSAGE_PAGE_SIZE`). */
const READ_AT_ONCE = 30;
/** Two reads' worth. */
const MESSAGE_COUNT = 45;
const NEWEST = `Line ${MESSAGE_COUNT}, run ${STAMP}.`;
/** The first message of the newest read: the one under the loading line. */
const FIRST_READ = `Line ${MESSAGE_COUNT - READ_AT_ONCE + 1}, run ${STAMP}.`;
const FIRST_OF_ALL = `Line 1, run ${STAMP}.`;
/** The loading line is this near the top of the list, the bar included: less than any topic is tall. */
const NEAR_TOP_PX = 60;
/** Further than the bar is tall, and not so far that the list is at its foot. */
const SCROLLED_ON_PX = 120;
/** More than the list is long, so one turn of the wheel reaches either end. */
const WHEEL_PAST_THE_END_PX = 20_000;

let starter: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2eparts${STAMP}`, name: 'E2E In Parts' });
  const authorId = starter.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: TITLE,
    messages: Array.from({ length: MESSAGE_COUNT }, (_, index) => ({
      authorId,
      text: `Line ${index + 1}, run ${STAMP}.`,
    })),
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

/**
 * Stop the page's read of the messages before the ones it has.
 *
 * @returns Lets the read through.
 */
const stopEarlierMessages = async (page: Page): Promise<() => void> => {
  let letThrough = (): void => {};
  const stopped = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route(
    ({ pathname, searchParams }) => pathname === '/api/board/messages' && searchParams.has('at'),
    async (route) => {
      await stopped;
      await route.continue();
    }
  );

  return letThrough;
};

/** Where one column fits, the bar that stays over the messages, with the way back to the topics. */
const barOverMessages = (page: Page): Locator =>
  boardMessageScroller(page).locator('[data-board-heads]');

/** The line at the top of the messages that says earlier ones are loading. */
const loadingEarlier = (page: Page): Locator =>
  page.getByRole('status', { name: 'Loading earlier messages' });

/**
 * Turn the wheel up over the messages until the list is at its top, as a
 * reader in a hurry does. The pointer is near the foot of the list, under
 * a topic that is shown over its top.
 */
const wheelToTop = async (page: Page): Promise<void> => {
  const list = boardMessageScroller(page);
  const height = await list.evaluate((box) => box.clientHeight);
  await list.hover({ position: { x: 40, y: height - 40 } });
  await page.mouse.wheel(0, -WHEEL_PAST_THE_END_PX);
  await expect.poll(() => boardMessagesScrolledTo(page)).toBe(0);
};

/**
 * The two windows, and in each what Show topic stays at the top right of
 * once the topic has gone, and how far under its top.
 */
const WINDOWS = [
  { where: 'two columns fit', size: ROOMY, staysOver: boardMessageScroller, under: 8 },
  { where: 'one column fits', size: PHONE, staysOver: barOverMessages, under: 4 },
] as const;

for (const { where, size, staysOver, under } of WINDOWS) {
  test(`where ${where}, a reader at the top of the messages read so far meets no topic until the first message is read`, async ({
    userPage,
  }) => {
    const letThrough = await stopEarlierMessages(userPage);
    await openBoardTopicAtNewest(userPage, { size, topicId, newest: NEWEST });
    const list = boardMessageScroller(userPage);
    const button = boardShowTopicButton(userPage);
    const firstRead = boardMessageRow(userPage, FIRST_READ);

    await test.step('at the top of what is read, the loading line is there and the topic is not', async () => {
      await wheelToTop(userPage);

      await expect(boardShownTopic(userPage)).toHaveCount(0);
      await expect(loadingEarlier(userPage)).toBeInViewport({ ratio: 1 });
      await expect(boardTopicInList(userPage)).toHaveCount(1);
      await expect(boardTopicInList(userPage)).toBeHidden();
      // The topic is out of sight still, so Show topic is offered as it was.
      await expect(button).toBeVisible();
      // Nothing of the topic's height is left over the loading line.
      const [messages, line, row, shows, over] = await edgesOfAll([
        list,
        loadingEarlier(userPage),
        firstRead,
        button,
        staysOver(userPage),
      ]);
      expect(line.top - messages.top).toBeLessThan(NEAR_TOP_PX);
      expect(row.top).toBeGreaterThan(line.bottom);
      // Show topic is where it stays once the topic has gone, though no topic is drawn before it, and covers no message.
      expect(Math.abs(shows.top - over.top - under)).toBeLessThan(1);
      expect(shows.bottom).toBeLessThanOrEqual(row.top);
    });

    await test.step('scrolled on a little, Show topic stays there', async () => {
      await userPage.mouse.wheel(0, SCROLLED_ON_PX);
      await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(SCROLLED_ON_PX);

      const [shows, over] = await edgesOfAll([button, staysOver(userPage)]);
      expect(Math.abs(shows.top - over.top - under)).toBeLessThan(1);
    });

    await test.step('the earlier messages come in over the one the reader was on, and the topic with them, out of sight', async () => {
      const [before] = await edgesOfAll([firstRead]);
      letThrough();

      await expect(boardMessageRow(userPage, FIRST_OF_ALL)).toHaveCount(1);
      await expect(loadingEarlier(userPage)).toHaveCount(0);
      const [after] = await edgesOfAll([firstRead]);
      expect(Math.abs(after.top - before.top)).toBeLessThan(1);
      // Drawn now, over the first message, which is out of sight above the reader.
      await expect(boardTopicInList(userPage)).toBeVisible();
      await expect(boardTopicInList(userPage)).not.toBeInViewport();
      await expect(button).toBeVisible();
      await expect(boardShownTopic(userPage)).toHaveCount(0);
    });

    await test.step('at the top of all of them the topic heads the list, and Show topic is gone', async () => {
      await wheelToTop(userPage);

      await expect(boardTopicHeader(userPage, TITLE)).toBeInViewport({ ratio: 1 });
      await expect(userPage.getByText('This is the start of the topic.')).toBeInViewport();
      await expect(button).toHaveCount(0);
      await expect(boardShownTopic(userPage)).toHaveCount(0);
    });
  });
}
