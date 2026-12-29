/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardTopicPath,
  boardTopicStrips,
  deleteBoardUsers,
  gotoBoard,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * A topic's strip in the topic list ends with its reply count, in the
 * strip's bottom right corner: on the line of its tags, or on the line of
 * its date when it has no tags. Where a thing is drawn is the browser's, so
 * it is proved here and not in a unit spec, whose page lays nothing out.
 *
 * Every test only reads the seeded topics, so they may share them.
 */

const STAMP = randomUUID().slice(0, 8);

/** One topic for each way a strip can end. */
const TOPICS = [
  { ending: 'one line of tags', tags: ['e2e', 'strip'] },
  { ending: 'no tags', tags: [] },
  {
    ending: 'more tags than a line holds',
    tags: Array.from({ length: 8 }, (_, index) => `e2e-strip-long-tag-${index + 1}`),
  },
] as const;

const WINDOWS = [
  ['two columns have room', { width: 1440, height: 1000 }, undefined],
  ['the topics column is as narrow as it gets', { width: 1024, height: 768 }, undefined],
  ['one column fits, on the narrowest phone', { width: 320, height: 640 }, '/community'],
] as const;

/** The least room between the count and what shares its line: the lines' own gap. */
const GAP = 8;
/**
 * How far over the foot of the strip's room the count's box may end. A chip
 * is taller than the words beside it and they share a baseline, so the
 * count ends a few pixels short. A line is 19px or more: at 6px the count
 * is on the last one.
 */
const LAST_LINE_SLACK = 6;

const titleOf = (ending: string): string => `E2E strip, ${ending}, ${STAMP}`;

let starter: StampedUser | undefined;
let openTopicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2estrip${STAMP}`, name: 'E2E Starter' });
  for (const { ending, tags } of TOPICS) {
    const topicId = await seedBoardTopic({
      creatorId: starter.id,
      title: titleOf(ending),
      messages: [{ authorId: starter.id, text: `A strip with ${ending}, run ${STAMP}.` }],
      tags: [...tags],
    });
    openTopicId ||= topicId;
  }
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

/**
 * The board in a window of this size, narrowed to this run's topics. It
 * opens on the first of them, so one strip is the open topic's card, or at
 * `path`: where one column fits, the list shows only at the board's own
 * address.
 *
 * It waits for the search's own answer: the list may hold these topics
 * before the search is asked for, and counting those would be no wait.
 */
const openBoard = async (
  page: Page,
  size: { width: number; height: number },
  path = boardTopicPath(openTopicId)
): Promise<void> => {
  await page.setViewportSize(size);
  await gotoBoard(page, path);
  const searched = page.waitForResponse(
    (response) => response.url().includes(`search=${STAMP}`) && response.ok()
  );
  await page.getByRole('searchbox', { name: 'Search topics' }).fill(STAMP);
  await searched;
  await expect(boardTopicStrips(page)).toHaveCount(TOPICS.length);
};

interface Corner {
  /** From the count's right edge to the right edge of the strip's room. */
  fromRight: number;
  /** From the count's bottom edge to the bottom edge of the strip's room. */
  fromBottom: number;
  /** The words of each part that shares the count's line and ends less than a gap short of it. */
  crowding: string[];
}

/** Where a strip's reply count is against the strip's room, every box read in one frame. */
const cornerOf = async (strip: Locator): Promise<Corner> => {
  await expect(strip.getByText(/^\d+ repl(y|ies)$/)).toBeVisible();
  // The date is empty in the server's markup, and the strip is laid out again once it fills.
  await expect(strip.locator('time')).toHaveText(/\d{4}$/);

  return strip.evaluate((item, gap) => {
    const room = item.firstElementChild;
    const parts = [...item.querySelectorAll('a, span, time')];
    const count = parts.find((part) => /^\d+ repl(y|ies)$/.test(part.textContent ?? ''));
    if (!room || !count) {
      throw new Error('The strip has no reply count');
    }
    const { paddingRight, paddingBottom } = getComputedStyle(room);
    const edge = room.getBoundingClientRect();
    const box = count.getBoundingClientRect();

    return {
      fromRight: edge.right - Number.parseFloat(paddingRight) - box.right,
      fromBottom: edge.bottom - Number.parseFloat(paddingBottom) - box.bottom,
      crowding: parts
        .filter((part) => !part.contains(count))
        .filter((part) => {
          const other = part.getBoundingClientRect();

          return other.bottom > box.top && other.top < box.bottom && other.right > box.left - gap;
        })
        .map((part) => part.textContent ?? ''),
    };
  }, GAP);
};

for (const [where, size, path] of WINDOWS) {
  for (const { ending } of TOPICS) {
    test(`the reply count of a topic with ${ending} is in its bottom right corner where ${where}`, async ({
      userPage,
    }) => {
      await openBoard(userPage, size, path);

      const { fromRight, fromBottom, crowding } = await cornerOf(
        boardTopicStrips(userPage).filter({ hasText: titleOf(ending) })
      );

      expect(fromRight).toBeCloseTo(0, 0);
      expect(fromBottom).toBeGreaterThanOrEqual(-0.5);
      expect(fromBottom).toBeLessThanOrEqual(LAST_LINE_SLACK);
      expect(crowding).toEqual([]);
    });
  }
}
