/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardTopicPath,
  boardTopicStrips,
  deleteBoardUsers,
  seedBoardTopic,
} from '../helpers/board';
import { openBoardSearchedFor } from '../helpers/board-topic-search';
import { routeCdn } from '../helpers/cdn-mock';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * A topic's strip in the topic list ends with its reply count, in the
 * strip's bottom right corner: on the line of its topic tags, or on the
 * line of its age when it has none. Where a thing is drawn is the
 * browser's, so it is proved here and not in a unit spec, whose page lays
 * nothing out.
 *
 * Every test only reads the seeded topics, so they may share them.
 */

const STAMP = randomUUID().slice(0, 8);

/** One topic for each way a strip can end, with no more topic tags than a topic may have. */
const TOPICS = [
  { ending: 'whose topic tags fill one line', tags: ['e2e', 'strip'] },
  { ending: 'with no topic tag', tags: [] },
  {
    ending: 'whose topic tags fill more than a line',
    tags: Array.from({ length: 5 }, (_, index) => `e2e-strip-long-tag-no-${index + 1}`),
  },
] as const;

const NARROWEST_PHONE = { width: 320, height: 640 };
const TWO_COLUMN_WINDOWS = [
  ['two columns have room', { width: 1440, height: 1000 }],
  ['the topics column is as narrow as it gets', { width: 1024, height: 768 }],
] as const;

/** The least room between the count and what shares its line: the lines' own gap. */
const GAP = 8;
/**
 * How far over the foot of the strip's room the count's box may end. A chip
 * is taller than the words beside it, 32px under a finger, and they share a
 * baseline, so the count ends a few pixels short. A line is 19px or more:
 * at 8px the count is on the last one.
 */
const LAST_LINE_SLACK = 8;

const titleOf = (ending: string): string => `E2E strip ${ending}, ${STAMP}`;

let starter: StampedUser | undefined;
const topicIds = new Map<string, string>();

test.beforeAll(async () => {
  starter = await createStampedUser({ handle: `e2estrip${STAMP}`, name: 'E2E Starter' });
  for (const { ending, tags } of TOPICS) {
    const topicId = await seedBoardTopic({
      creatorId: starter.id,
      title: titleOf(ending),
      messages: [{ authorId: starter.id, text: `A topic ${ending}, run ${STAMP}.` }],
      tags: [...tags],
    });
    topicIds.set(ending, topicId);
  }
});

test.afterAll(async () => {
  await deleteBoardUsers([starter]);
});

/**
 * The board's address with this seeded topic open and the topic list
 * showing: where one column fits, the list lies over what is open only when
 * the address asks for it. The address names the open topic, as the board
 * opens one of its own choosing otherwise.
 */
const listPathWithOpen = (ending: string): string => {
  const topicId = topicIds.get(ending);
  if (!topicId) {
    throw new Error(`No topic ${ending} was seeded`);
  }

  return `${boardTopicPath(topicId)}&list=first`;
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
  // The age is empty in the server's markup, and the strip is laid out again once it fills.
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

interface StripCase {
  size: { width: number; height: number };
  /** The topic whose strip is measured. */
  ending: string;
  /** The topic that is open: the measured one, whose strip is then a card, or another. */
  openEnding: string;
}

/** The corner of one topic's strip, on a board narrowed to this run's topics. */
const measuredCorner = async (
  page: Page,
  { size, ending, openEnding }: StripCase
): Promise<Corner> => {
  await openBoardSearchedFor(page, {
    size,
    path: listPathWithOpen(openEnding),
    search: STAMP,
    topicCount: TOPICS.length,
  });
  const strip = boardTopicStrips(page).filter({ hasText: titleOf(ending) });
  // The open topic's title is marked, and no other part of these strips is.
  await expect(strip.locator('[aria-current="true"]')).toHaveCount(ending === openEnding ? 1 : 0);

  return cornerOf(strip);
};

const expectBottomRight = ({ fromRight, fromBottom, crowding }: Corner): void => {
  expect(fromRight).toBeCloseTo(0, 0);
  expect(fromBottom).toBeGreaterThanOrEqual(-0.5);
  expect(fromBottom).toBeLessThanOrEqual(LAST_LINE_SLACK);
  expect(crowding).toEqual([]);
};

// The open topic's strip is a card with a border, which leaves its words the least room.
for (const [where, size] of TWO_COLUMN_WINDOWS) {
  for (const { ending } of TOPICS) {
    test(`the reply count of the open topic, ${ending}, is in its card’s bottom right corner where ${where}`, async ({
      userPage,
    }) => {
      expectBottomRight(await measuredCorner(userPage, { size, ending, openEnding: ending }));
    });
  }
}

// A phone is pressed with a finger, to which a topic tag is taller than to a mouse.
for (const [index, { ending }] of TOPICS.entries()) {
  for (const [state, openEnding] of [
    ['the open topic', ending],
    ['a topic that is not open', TOPICS[(index + 1) % TOPICS.length].ending],
  ] as const) {
    test(`the reply count of ${state}, ${ending}, is in its strip’s bottom right corner on the narrowest phone`, async ({
      browser,
    }) => {
      const context = await browser.newContext({ hasTouch: true, isMobile: true });
      await routeCdn(context);
      const page = await context.newPage();

      const corner = await measuredCorner(page, { size: NARROWEST_PHONE, ending, openEnding });

      expectBottomRight(corner);
      await context.close();
    });
  }
}
