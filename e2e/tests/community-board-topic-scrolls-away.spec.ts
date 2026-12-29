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
  boardMessageScroller,
  boardMessagesScrolledTo,
  boardShowTopicButton,
  boardShownTopic,
  boardTopicFades,
  boardTopicHeader,
  hideBoardTopic,
  openBoardTopicAtNewest,
  recordBoardTopicFades,
} from '../helpers/board-topic-pane';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The topic that heads its messages scrolls away with them, so they have
 * the pane, and Show topic stays behind at the top of the list once the
 * reader has hidden the topic that opens over them. What scrolls, what
 * stays and what is drawn over what are the browser's, so they are proved
 * here and not in a unit spec, whose page lays nothing out. What Show topic
 * does is in `community-board-show-topic.spec.ts`.
 *
 * Every test only reads the seeded topics, so they may share them.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E scrolling topic ${STAMP}`;
const BRIEF_TITLE = `E2E brief topic ${STAMP}`;
const MESSAGE_COUNT = 16;
const NEWEST = `Line ${MESSAGE_COUNT}, run ${STAMP}.`;

let starter: StampedUser | undefined;
let topicId = '';
let briefTopicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2eaway${STAMP}`, name: 'E2E Starter' });
  const authorId = starter.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: TITLE,
    messages: Array.from({ length: MESSAGE_COUNT }, (_, index) => ({
      authorId,
      text: `Line ${index + 1}, run ${STAMP}.`,
    })),
  });
  briefTopicId = await seedBoardTopic({
    creatorId: authorId,
    title: BRIEF_TITLE,
    messages: [{ authorId, text: `The only line, run ${STAMP}.` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

/** What holds the search bar and Report abuse, over the list. A message has a header too. */
const searchBar = (page: Page): Locator =>
  page
    .locator('[data-board-panel="messages"] header')
    .filter({ has: page.getByRole('searchbox', { name: 'Search messages' }) });

for (const [where, size, pixels] of [
  ['two columns fit', ROOMY, 25],
  ['one column fits', PHONE, 19],
] as const) {
  test(`a topic’s title is ${pixels}px where ${where}, two-thirds of what it was`, async ({
    userPage,
  }) => {
    await openBoardTopicAtNewest(userPage, { size, topicId, newest: NEWEST });

    // Where its reader sees it as it opens: over the messages.
    await expect(
      boardShownTopic(userPage).getByRole('heading', { level: 2, name: TITLE })
    ).toHaveCSS('font-size', `${pixels}px`);
  });
}

test('the topic in the list scrolls away with its messages, behind the search bar', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  await hideBoardTopic(userPage);
  const list = boardMessageScroller(userPage);
  const topic = boardTopicHeader(userPage, TITLE);

  await test.step('at the newest message, the topic is above the list and out of sight', async () => {
    const [messages, head] = await edgesOfAll([list, topic]);

    expect(head.bottom).toBeLessThanOrEqual(messages.top + 0.5);
  });

  await test.step('half way out, its top half is behind the search bar', async () => {
    // A whole number of pixels: the browser scrolls to no other.
    const half = Math.round(
      (await topic.evaluate((box) => box.getBoundingClientRect().height)) / 2
    );
    await list.evaluate((box, top) => {
      box.scrollTop = top;
    }, half);
    await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(half);

    const [bar, head] = await edgesOfAll([searchBar(userPage), topic]);
    expect(head.top).toBeLessThan(bar.bottom);
    expect(head.bottom).toBeGreaterThan(bar.bottom);
    // A point in the search bar, over where the topic's top half is.
    const inFront = await searchBar(userPage).evaluate(
      (over, [x, y]) => {
        const hit = document.elementFromPoint(x, y);

        return hit !== null && over.contains(hit);
      },
      [(head.left + head.right) / 2, bar.bottom - 6] as const
    );
    expect(inFront).toBe(true);
  });
});

test('Show topic stays at the top right of the list as the messages scroll under it', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  await hideBoardTopic(userPage);
  const list = boardMessageScroller(userPage);
  const button = boardShowTopicButton(userPage);
  const newest = boardMessageRow(userPage, NEWEST);
  const [messages, atRest, row] = await edgesOfAll([list, button, newest]);
  const startedAt = await boardMessagesScrolledTo(userPage);

  await list.evaluate((box) => box.scrollBy(0, -120));
  await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(startedAt - 120);

  const [scrolled, rowScrolled] = await edgesOfAll([button, newest]);
  expect(scrolled).toEqual(atRest);
  expect(rowScrolled.top).toBe(row.top + 120);
  expect(atRest.top - messages.top).toBe(8);
  expect(messages.right - atRest.right).toBe(16);
});

test('a topic that is in sight in the list as it opens has nothing over it, and no Show topic', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await userPage.setViewportSize(ROOMY);
  await gotoBoard(userPage, boardTopicPath(briefTopicId));
  // The list has been placed: its only message is on screen.
  await expect(boardMessageRow(userPage, `The only line, run ${STAMP}.`)).toBeInViewport();

  const [messages, head] = await edgesOfAll([
    boardMessageScroller(userPage),
    boardTopicHeader(userPage, BRIEF_TITLE),
  ]);

  expect(head.top).toBe(messages.top);
  await expect(boardMessageScroller(userPage).locator('[data-board-topic-head]')).toHaveCount(1);
  await expect(boardMessageScroller(userPage).locator('[inert]')).toHaveCount(0);
  await expect(boardShownTopic(userPage)).toHaveCount(0);
  await expect(boardShowTopicButton(userPage)).toHaveCount(0);
  // Nor was one there for a moment as the page opened.
  expect(await boardTopicFades(userPage)).toEqual([]);
});
