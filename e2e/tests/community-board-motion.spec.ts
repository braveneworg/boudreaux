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
import { routeCdn } from '../helpers/cdn-mock';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * What moves on the board: a posted message comes in from the right, and the
 * bar beside a list shows while it scrolls. Each animation is written down as
 * the page starts it, so nothing here depends on catching one on its way.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E motion ${STAMP}`;
const POSTED_LINE = `Coming in, run ${STAMP}.`;

let member: StampedUser | undefined;
let topicId = '';

interface Started {
  row: string | null;
  property: string;
  duration: number;
}

declare global {
  // The page's own list of what it has animated.
  var boardAnimations: Started[] | undefined;
}

/** Have the page write down every animation it starts on a message. */
const recordAnimations = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    globalThis.boardAnimations = [];
    const start = Element.prototype.animate;
    Element.prototype.animate = function animate(keyframes, options) {
      const animation = start.call(this, keyframes, options);
      const row = this.getAttribute('data-board-message');
      const effect = animation.effect as KeyframeEffect;
      const property = 'opacity' in (effect.getKeyframes()[0] ?? {}) ? 'opacity' : 'transform';
      if (row !== null) {
        const duration = Number(effect.getTiming().duration);
        globalThis.boardAnimations?.push({ row, property, duration });
      }

      return animation;
    };
  });
};

const animations = (page: Page): Promise<Started[]> =>
  page.evaluate(() => globalThis.boardAnimations ?? []);

const post = async (page: Page): Promise<void> => {
  await writeInBoardEditor(
    page,
    page.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` }),
    POSTED_LINE
  );
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(boardMessageRow(page, POSTED_LINE).last()).toBeInViewport();
};

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2emotion${STAMP}`, name: 'E2E Motion' });
  const authorId = member.id;
  topicId = await seedBoardTopic({
    creatorId: authorId,
    title: TOPIC_TITLE,
    messages: Array.from({ length: 16 }, (_, index) => ({
      authorId,
      text: `Line ${index + 1}, run ${STAMP}.`,
    })),
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

test('a posted message slides in quicker than it fades, and nothing else moves', async ({
  browser,
}) => {
  const page = await openBoardPageAs(browser, member);
  await recordAnimations(page);
  await gotoBoard(page, boardTopicPath(topicId));
  expect(await animations(page)).toEqual([]);

  await post(page);

  const started = await animations(page);
  expect(started.map(({ property }) => property).sort()).toEqual(['opacity', 'transform']);
  const [fade, slide] = ['opacity', 'transform'].map((property) =>
    started.find((animation) => animation.property === property)
  );
  expect(slide?.row).toBe(fade?.row);
  expect(slide?.duration).toBeLessThan(fade?.duration ?? 0);

  await page.context().close();
});

test('nothing moves for a reader who asked for less motion', async ({ browser }) => {
  const page = await openBoardPageAs(browser, member);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordAnimations(page);
  await gotoBoard(page, boardTopicPath(topicId));

  await post(page);

  expect(await animations(page)).toEqual([]);

  await page.context().close();
});

for (const [pointer, hasTouch, width] of [
  ['a finger', true, 40],
  ['a mouse', false, 20],
] as const) {
  test(`the bar shows as the messages scroll, ${width}px wide to ${pointer}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ hasTouch, isMobile: hasTouch });
    await routeCdn(context);
    const page = await context.newPage();
    await gotoBoard(page, boardTopicPath(topicId));
    const list = page.locator('[data-board-panel="messages"] [data-board-scroller]');
    const thumb = page.locator('[data-board-panel="messages"] [data-board-thumb]');
    await expect(thumb).toHaveCount(0);

    await list.evaluate((element) => element.scrollBy(0, -300));

    await expect(thumb).toBeVisible();
    const drawn = await thumb.evaluate((element) => ({
      area: Number.parseFloat(getComputedStyle(element, '::before').width),
      bar: element.firstElementChild?.getBoundingClientRect().width,
    }));
    expect(drawn).toEqual({ area: width, bar: 3 });
    // It takes no width from the messages, and goes when they are still.
    expect(
      await list.evaluate((element: HTMLElement) => element.offsetWidth - element.clientWidth)
    ).toBe(0);
    await expect(thumb).toHaveCount(0);

    await context.close();
  });
}
