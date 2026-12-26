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
  seedBoardReply,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The site has one theme, a light one, whatever the reader's computer is set
 * to. A `dark:` style that followed the computer once laid a pale background
 * under the white words of a black button as it was hovered.
 */

const STAMP = randomUUID().slice(0, 8);
const LINE = `Said once, run ${STAMP}.`;

let reader: StampedUser | undefined;
let topicId = '';

/** An element's colours, once they have stopped changing. */
const settledColours = (element: Locator): Promise<{ background: string; words: string }> =>
  element.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map(({ finished }) => finished));
    const { backgroundColor, color } = getComputedStyle(node);

    return { background: backgroundColor, words: color };
  });

test.beforeAll(async () => {
  reader = await createStampedUser({ handle: `e2edark${STAMP}`, name: 'E2E Dark' });
  const authorId = reader.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: `E2E dark ${STAMP}`,
    messages: [{ authorId, text: LINE }],
  });
  await seedBoardReply({ topicId, parentText: LINE, authorId, text: `Answered, run ${STAMP}.` });
});

test.afterAll(async () => {
  await deleteBoardUsers([reader]);
});

/** The colours of a message's open "1 reply" button under the pointer. */
const hoveredColours = async (page: Page): Promise<{ background: string; words: string }> => {
  await gotoBoard(page, boardTopicPath(topicId));
  const toggle = boardMessageRow(page, LINE).getByRole('button', { name: '1 reply' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.hover();

  return settledColours(toggle);
};

test('a hovered button looks the same whatever theme the computer or browser asks for', async ({
  browser,
}) => {
  const page = await openBoardPageAs(browser, reader);
  await page.emulateMedia({ colorScheme: 'light' });
  const inLight = await hoveredColours(page);

  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await hoveredColours(page)).toEqual(inLight);

  // Any site served from the same address, as localhost:3000 is, may have saved this.
  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  expect(await hoveredColours(page)).toEqual(inLight);

  await page.context().close();
});
