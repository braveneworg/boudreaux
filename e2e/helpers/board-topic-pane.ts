/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import { boardMessageRow, boardTopicPath, gotoBoard } from './board';

import type { Locator, Page } from '@playwright/test';

/** A fade the page started on a topic shown over its messages. */
export interface BoardTopicFade {
  from: number;
  to: number;
  /** In milliseconds. */
  duration: number;
}

/** A window in which the board has two columns, and room. */
export const BOARD_ROOMY = { width: 1440, height: 900 };
/** A window in which the board has one column, and a bar with the way back over the messages. */
export const BOARD_PHONE = { width: 390, height: 844 };

/** How long a topic takes to fade in and out over its messages, in milliseconds. */
const QUICK = 150;
/** The fade that brings a topic in over its messages. */
export const BOARD_TOPIC_FADE_IN: BoardTopicFade = { from: 0, to: 1, duration: QUICK };
/** The fade that takes it away. */
export const BOARD_TOPIC_FADE_OUT: BoardTopicFade = { from: 1, to: 0, duration: QUICK };

declare global {
  // The page's own list of the fades it has started on a topic shown over its messages.
  var boardTopicFades: BoardTopicFade[] | undefined;
}

/** The list an open topic and its messages scroll in. */
export const boardMessageScroller = (page: Page): Locator =>
  page.locator('[data-board-panel="messages"] [data-board-scroller]');

/**
 * An open topic's header, at the head of its messages. It is not found
 * while the topic is shown over them: the one in the list is hidden from a
 * role locator then, as it is from a screen reader.
 */
export const boardTopicHeader = (page: Page, title: string): Locator =>
  boardMessageScroller(page).getByRole('heading', { level: 2, name: title }).locator('..');

/** The box the open topic is in, inside the list it heads: there whether the topic is drawn or not. */
export const boardTopicInList = (page: Page): Locator =>
  boardMessageScroller(page).locator('[data-board-topic-head]');

/** The button that brings an open topic back over its messages. */
export const boardShowTopicButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Show topic' });

/** An open topic, shown over its messages. */
export const boardShownTopic = (page: Page): Locator => page.getByRole('dialog', { name: 'Topic' });

/** The button at the foot of a topic shown over its messages, which hides it. */
export const boardHideTopicButton = (page: Page): Locator =>
  boardShownTopic(page).getByRole('button', { name: 'Hide topic' });

/** Hide the topic that is over the messages, as a reader does with its button. */
export const hideBoardTopic = async (page: Page): Promise<void> => {
  await boardHideTopicButton(page).click();
  await expect(boardShownTopic(page)).toHaveCount(0);
};

/**
 * Scroll an open topic's list down as a reader with a mouse does, so the
 * topic is not drawn over what a step reaches for under the fold: a scroll
 * the page does not hear a reader make, as the one a click makes, draws it
 * there. The page hears no scroll in a list that all fits, so this waits
 * until there is more than fits, and then for Show topic, which says the
 * topic is no longer wanted over the list.
 */
export const scrollBoardMessagesAsReader = async (page: Page): Promise<void> => {
  const list = boardMessageScroller(page);
  await expect.poll(() => list.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true);
  await list.hover();
  await page.mouse.wheel(0, 400);
  await expect(boardShowTopicButton(page)).toBeVisible();
};

/** How far the list of messages is scrolled from its top, in pixels. */
export const boardMessagesScrolledTo = (page: Page): Promise<number> =>
  boardMessageScroller(page).evaluate((box) => box.scrollTop);

interface TopicAtNewest {
  size: { width: number; height: number };
  topicId: string;
  /** The text of the topic's newest message. */
  newest: string;
}

/**
 * Open a topic with more messages than fit, in a window of this size, and
 * wait until the list is at its newest one, where it opens, and the topic
 * is over the messages, as it is when the one in the list is out of sight.
 */
export const openBoardTopicAtNewest = async (
  page: Page,
  { size, topicId, newest }: TopicAtNewest
): Promise<void> => {
  await page.setViewportSize(size);
  await gotoBoard(page, boardTopicPath(topicId));
  await expect(boardMessageRow(page, newest)).toBeInViewport();
  await expect(boardShownTopic(page)).toBeVisible();
};

/**
 * Have the page write down every fade it starts on a topic shown over its
 * messages. Called before the page is opened.
 */
export const recordBoardTopicFades = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    globalThis.boardTopicFades = [];
    const start = Element.prototype.animate;
    Element.prototype.animate = function animate(keyframes, options) {
      const animation = start.call(this, keyframes, options);
      const effect = animation.effect as KeyframeEffect;
      const steps = effect.getKeyframes().map(({ opacity }) => Number(opacity));
      if (this.getAttribute('role') === 'dialog') {
        globalThis.boardTopicFades?.push({
          from: steps.at(0) ?? Number.NaN,
          to: steps.at(-1) ?? Number.NaN,
          duration: Number(effect.getTiming().duration),
        });
      }

      return animation;
    };
  });
};

/**
 * The fades the page started, in order, each once. A development server
 * mounts a component twice, so the fade that brings the topic in starts
 * twice there and once on a production build.
 */
export const boardTopicFades = async (page: Page): Promise<BoardTopicFade[]> => {
  const started = await page.evaluate(() => globalThis.boardTopicFades ?? []);

  return started.filter(
    (fade, index) => index === 0 || JSON.stringify(fade) !== JSON.stringify(started[index - 1])
  );
};
