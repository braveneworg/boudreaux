/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardMessageRow,
  boardTopicLink,
  boardTopicPath,
  deleteBoardUsers,
  expectBoardReady,
  openBoardPageAs,
  seedBoardTopic,
  writeInBoardEditor,
} from '../helpers/board';
import {
  BOARD_PHONE as PHONE,
  BOARD_ROOMY as ROOMY,
  BOARD_TOPIC_FADE_IN as FADE_IN,
  BOARD_TOPIC_FADE_OUT as FADE_OUT,
  boardMessageScroller,
  boardMessagesScrolledTo,
  boardShowTopicButton,
  boardShownTopic,
  boardTopicFades,
  boardTopicHeader,
  openBoardTopicAtNewest,
  recordBoardTopicFades,
} from '../helpers/board-topic-pane';
import { edgesOfAll } from '../helpers/layout-edges';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * An open topic is in front of its reader as it opens, though the list is
 * at its newest message: it is over the messages until the reader scrolls
 * them, then Show topic is offered, and at the top of the list the topic
 * heads it again. Whose scroll it was, and what the wheel reaches, are the
 * browser's, so they are proved here. How the shown topic is drawn, hidden
 * and shown again by its buttons is in `community-board-show-topic.spec.ts`.
 *
 * The test that posts has a topic of its own; the others only read theirs.
 */

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E topic in front ${STAMP}`;
const WRITTEN_IN_TITLE = `E2E topic written in ${STAMP}`;
const MESSAGE_COUNT = 16;
const NEWEST = `Line ${MESSAGE_COUNT}, run ${STAMP}.`;
const POSTED_LINE = `Coming in, run ${STAMP}.`;

let member: StampedUser | undefined;
let topicId = '';
let writtenInTopicId = '';

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2efront${STAMP}`, name: 'E2E In Front' });
  const authorId = member.id;
  const messages = Array.from({ length: MESSAGE_COUNT }, (_, index) => ({
    authorId,
    text: `Line ${index + 1}, run ${STAMP}.`,
  }));
  topicId = await seedBoardTopic({ creatorId: authorId, title: TITLE, messages });
  writtenInTopicId = await seedBoardTopic({
    creatorId: authorId,
    title: WRITTEN_IN_TITLE,
    messages,
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

for (const [where, size] of [
  ['two columns fit', ROOMY],
  ['one column fits', PHONE],
] as const) {
  test(`where ${where}, the reader’s scroll takes the topic away and Show topic is offered; at the top the topic heads the list again`, async ({
    userPage,
  }) => {
    await recordBoardTopicFades(userPage);
    await openBoardTopicAtNewest(userPage, { size, topicId, newest: NEWEST });
    const list = boardMessageScroller(userPage);
    const shown = boardShownTopic(userPage);
    const button = boardShowTopicButton(userPage);
    const startedAt = await boardMessagesScrolledTo(userPage);

    await test.step('the wheel on the messages scrolls them, and the topic fades out', async () => {
      await boardMessageRow(userPage, NEWEST).hover();
      await userPage.mouse.wheel(0, -160);

      await expect(shown).toHaveCount(0);
      await expect(button).toBeVisible();
      // The reader was not in the topic: the focus is not taken to the button.
      await expect(button).not.toBeFocused();
      expect(await boardTopicFades(userPage)).toEqual([FADE_IN, FADE_OUT]);
      await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(startedAt - 160);
    });

    await test.step('at the top of the list the topic heads it, with nothing over it or offered', async () => {
      await list.evaluate((box) => box.scrollTo(0, 0));
      await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(0);

      await expect(button).toHaveCount(0);
      await expect(shown).toHaveCount(0);
      await expect(list.locator('[inert]')).toHaveCount(0);
      await expect(boardTopicHeader(userPage, TITLE)).toBeInViewport({ ratio: 1 });
    });

    await test.step('scrolled down again until the topic is gone, Show topic is back', async () => {
      await list.evaluate((box) => box.scrollTo(0, box.scrollHeight));

      await expect(button).toBeVisible();
      await expect(shown).toHaveCount(0);
    });
  });
}

test('the wheel over a shown topic that fits takes it away too, and the list stays where it was', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const shown = boardShownTopic(userPage);
  const startedAt = await boardMessagesScrolledTo(userPage);

  await shown.getByRole('heading', { level: 2, name: TITLE }).hover();
  await userPage.mouse.wheel(0, -160);

  await expect(shown).toHaveCount(0);
  await expect(boardShowTopicButton(userPage)).toBeVisible();
  expect(await boardMessagesScrolledTo(userPage)).toBe(startedAt);
});

test('a key that scrolls, pressed after a press on a message’s words, takes the topic away', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const startedAt = await boardMessagesScrolledTo(userPage);

  // The press gives the list the focus, and scrolls nothing.
  await boardMessageRow(userPage, NEWEST).getByText(NEWEST).click();
  await expect(boardShownTopic(userPage)).toBeVisible();
  await userPage.keyboard.press('PageUp');

  await expect(boardShownTopic(userPage)).toHaveCount(0);
  await expect(boardShowTopicButton(userPage)).toBeVisible();
  await expect.poll(() => boardMessagesScrolledTo(userPage)).toBeLessThan(startedAt);
});

test('where one column fits, a topic the reader scrolled away is shown again when they open it again from the list of topics', async ({
  userPage,
}) => {
  await openBoardTopicAtNewest(userPage, { size: PHONE, topicId, newest: NEWEST });
  await boardMessageRow(userPage, NEWEST).hover();
  await userPage.mouse.wheel(0, -160);
  await expect(boardShownTopic(userPage)).toHaveCount(0);

  // A tag pressed in the topic leads to the list of topics, and the address names the topic still.
  await boardShowTopicButton(userPage).click();
  await boardShownTopic(userPage).getByRole('link', { name: '#e2e, show its topics' }).click();
  await userPage.getByRole('searchbox', { name: 'Search topics' }).fill(STAMP);
  await boardTopicLink(userPage, TITLE).click();

  // In front of its reader again: over the messages, or heading a list that is at its top.
  await expect(userPage.getByRole('heading', { level: 2, name: TITLE })).toBeInViewport();
  await expect(boardShowTopicButton(userPage)).toHaveCount(0);
});

test('a scroll the page makes itself, without the reader, leaves the topic over the messages', async ({
  userPage,
}) => {
  await recordBoardTopicFades(userPage);
  await openBoardTopicAtNewest(userPage, { size: ROOMY, topicId, newest: NEWEST });
  const startedAt = await boardMessagesScrolledTo(userPage);

  await boardMessageScroller(userPage).evaluate((box) => box.scrollBy(0, -160));
  await expect.poll(() => boardMessagesScrolledTo(userPage)).toBe(startedAt - 160);
  // Two frames on, the page has heard of that scroll and drawn what it made of it.
  await userPage.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })
  );

  expect(await boardTopicFades(userPage)).toEqual([FADE_IN]);
  await expect(boardShownTopic(userPage)).toBeVisible();
});

test('a message the reader sends, which the list scrolls to by itself, leaves the topic over the messages', async ({
  browser,
}) => {
  const page = await openBoardPageAs(browser, member);
  await recordBoardTopicFades(page);
  await page.setViewportSize(ROOMY);
  await page.goto(boardTopicPath(writtenInTopicId));
  await expectBoardReady(page);
  await expect(boardMessageRow(page, NEWEST)).toBeInViewport();
  const shown = boardShownTopic(page);
  await expect(shown).toBeVisible();
  const startedAt = await boardMessagesScrolledTo(page);

  await writeInBoardEditor(
    page,
    page.getByRole('textbox', { name: `Message ${WRITTEN_IN_TITLE}` }),
    POSTED_LINE
  );
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(boardMessageRow(page, POSTED_LINE).last()).toBeInViewport();
  // The list is longer by the message, and has come to rest at its new end.
  await expect.poll(() => boardMessagesScrolledTo(page)).toBeGreaterThan(startedAt);
  await expect
    .poll(() =>
      boardMessageScroller(page).evaluate(
        (box) => box.scrollHeight - box.clientHeight - box.scrollTop
      )
    )
    .toBeLessThan(1);

  const [over, posted] = await edgesOfAll([shown, boardMessageRow(page, POSTED_LINE).last()]);
  expect(posted.top).toBeGreaterThanOrEqual(over.bottom);
  // It has not begun to go: the list's own scroll sent nothing away.
  expect(await boardTopicFades(page)).toEqual([FADE_IN]);
  await page.context().close();
});
