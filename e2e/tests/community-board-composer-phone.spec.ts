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
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * The composer on the smallest phone the board is built for: Send sits
 * beside the button that attaches, so the field's own line and one line of
 * controls are all it takes from the messages.
 *
 * Both members are stamped users of this run: a leave to attach is state
 * no other spec may see on a seeded user.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E phone composer ${STAMP}`;
const LIMITS = 'Video up to 500 MB. Audio up to 50 MB.';

/** An iPhone SE of the first generation. */
const PHONE = { width: 320, height: 568 };
/** The height of the board's small buttons, which Send takes on a phone. */
const SMALL_BUTTON_HEIGHT = 34;
/** The least space between the two buttons of the line. */
const BUTTON_GAP = 12;
/**
 * The most the composer may take of the screen's 568px. With Send on a line
 * of its own and the limits on two, it took 262.
 */
const COMPOSER_MOST = 200;
/** How far rounding may put two edges apart. */
const ROUNDING = 1;

interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let attaching: StampedUser | undefined;
let writing: StampedUser | undefined;
let topicId = '';

/** The composer's boxes, read in one frame: `null` for a part that is not on screen. */
const composerEdges = async (
  page: Page
): Promise<{
  field: Edges;
  send: Edges;
  attach: Edges | null;
  limits: Edges | null;
  composerHeight: number;
  pageWidth: number;
}> =>
  // The page has a footer of its own: the composer's is the one with the field.
  page
    .locator('footer')
    .filter({ has: page.getByRole('textbox') })
    .evaluate((footer, limitsText) => {
      const edgesOf = (element: Element | null | undefined): Edges | null => {
        if (!element) {
          return null;
        }
        const { top, right, bottom, left } = element.getBoundingClientRect();

        return { top, right, bottom, left };
      };
      const buttons = [...footer.querySelectorAll('button')];
      const named = (name: string): Element | undefined =>
        buttons.find((button) => button.textContent?.trim() === name);
      const field = edgesOf(footer.querySelector('[role="textbox"]')?.closest('.border-2'));
      const send = edgesOf(named('Send'));
      if (field === null || send === null) {
        throw new Error('The composer shows no field, or no Send');
      }

      return {
        field,
        send,
        attach: edgesOf(buttons.find((button) => button.textContent?.includes('Attach'))),
        limits: edgesOf(
          [...footer.querySelectorAll('span')].find((span) => span.textContent === limitsText)
        ),
        composerHeight: footer.getBoundingClientRect().height,
        pageWidth: document.documentElement.scrollWidth,
      };
    }, LIMITS);

const openComposer = async (page: Page): Promise<void> => {
  await page.setViewportSize(PHONE);
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
};

test.beforeAll(async () => {
  attaching = await createStampedUser({ handle: `e2ephoneatt${STAMP}`, name: 'E2E Attaching' });
  writing = await createStampedUser({ handle: `e2ephonewri${STAMP}`, name: 'E2E Writing' });
  await database.create('boardMember', {
    userId: attaching.id,
    attachAllowedAt: new Date(),
    attachAllowedBy: attaching.id,
  });
  topicId = await seedBoardTopic({
    creatorId: writing.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: writing.id, text: `Anyone trading flexis, run ${STAMP}?` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([attaching, writing]);
});

test('on a phone, Send sits to the right of the button that attaches', async ({ browser }) => {
  const page = await openBoardPageAs(browser, attaching);
  await openComposer(page);
  await expect(page.getByRole('button', { name: 'Attach video or audio' })).toBeEnabled();
  await expect(page.getByText(LIMITS)).toBeVisible();

  const { field, send, attach, limits, composerHeight, pageWidth } = await composerEdges(page);
  if (attach === null || limits === null) {
    throw new Error('The composer shows no button that attaches, or no limits');
  }

  // One line of controls under the field: the two buttons start level.
  expect(attach.top).toBeGreaterThanOrEqual(field.bottom);
  expect(Math.abs(send.top - attach.top)).toBeLessThanOrEqual(ROUNDING);
  expect(send.left - attach.right).toBeGreaterThanOrEqual(BUTTON_GAP);
  // Send is the small button here, and nothing runs off the screen.
  expect(send.bottom - send.top).toBeCloseTo(SMALL_BUTTON_HEIGHT, 0);
  expect(send.right).toBeLessThanOrEqual(field.right + ROUNDING);
  expect(pageWidth).toBe(PHONE.width);
  // The limits have a line of their own, under both buttons, from the left edge.
  expect(limits.top).toBeGreaterThanOrEqual(Math.max(attach.bottom, send.bottom));
  expect(Math.abs(limits.left - attach.left)).toBeLessThanOrEqual(ROUNDING);
  expect(limits.bottom - limits.top).toBeLessThan(SMALL_BUTTON_HEIGHT);
  expect(composerHeight).toBeLessThan(COMPOSER_MOST);

  await page.context().close();
});

test('on a phone, a member who cannot attach has Send alone on the right', async ({ browser }) => {
  const page = await openBoardPageAs(browser, writing);
  await openComposer(page);

  const { field, send, attach, pageWidth } = await composerEdges(page);

  expect(attach).toBeNull();
  expect(send.top).toBeGreaterThanOrEqual(field.bottom);
  expect(send.bottom - send.top).toBeCloseTo(SMALL_BUTTON_HEIGHT, 0);
  expect(Math.abs(send.right - field.right)).toBeLessThanOrEqual(ROUNDING);
  expect(pageWidth).toBe(PHONE.width);

  await page.context().close();
});
