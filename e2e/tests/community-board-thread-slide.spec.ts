/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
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
import type { Browser, Locator, Page } from '@playwright/test';

/**
 * A message's thread slides open and shut under it. The slide is the
 * browser's own, so it is proved here and not in a unit spec, whose page
 * has no animations: the box grows from nothing to the thread's height and
 * shrinks back, it waits for the replies before it moves, it stays open
 * while replies that did not load are asked for again, and a reader who
 * asked for less motion gets none.
 *
 * Every test only reads the one seeded topic, so they may share it.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E sliding thread ${STAMP}`;
const MESSAGE = `Who has the tape, run ${STAMP}?`;
const REPLY = `It is in the van, run ${STAMP}.`;

/**
 * Slow enough that a slide is still in flight when a test reaches it. A
 * test stops the slide and moves it by hand, so none waits this long.
 */
const SLOW_SLIDE = '[data-slot="collapsible-content"] { animation-duration: 60s !important; }';

/** How far into a slide its box is measured: its start, its middle, and all but its end. */
const MEASURED_AT = [0, 0.5, 0.99];

let starter: StampedUser | undefined;
let member: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  starter = await createStampedUser(prisma, { handle: `e2eslide${STAMP}`, name: 'E2E Starter' });
  member = await createStampedUser(prisma, { handle: `e2eslider${STAMP}`, name: 'E2E Member' });
  topicId = await seedBoardTopic(prisma, {
    creatorId: starter.id,
    title: TITLE,
    messages: [{ authorId: starter.id, text: MESSAGE }],
  });
  await seedBoardReply(prisma, {
    topicId,
    parentText: MESSAGE,
    authorId: member.id,
    text: REPLY,
  });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [starter, member]);
  await prisma.$disconnect();
});

/** The seeded message's thread, as a member's page shows it. */
interface OpenedThread {
  page: Page;
  /** The button under the message that opens and shuts its thread. */
  toggle: Locator;
  /** The box the thread slides in. */
  box: Locator;
  /** The thread itself: the replies and the field for a new one. */
  thread: Locator;
  /** The seeded reply. */
  reply: Locator;
  /** Where a reply is written. */
  field: Locator;
}

const openTopic = async (browser: Browser): Promise<OpenedThread> => {
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page, boardTopicPath(topicId));
  await page.addStyleTag({ content: SLOW_SLIDE });
  const row = boardMessageRow(page, MESSAGE);

  return {
    page,
    toggle: row.getByRole('button', { name: '1 reply' }),
    box: row.locator('[data-slot="collapsible-content"]'),
    thread: row.getByRole('group', { name: /^Replies to @/ }),
    reply: row.getByRole('article').filter({ hasText: REPLY }),
    field: row.getByRole('textbox', { name: /^Reply to @/ }),
  };
};

/** The names of the CSS animations running on the box. */
const slidesRunning = (box: Locator): Promise<string[]> =>
  box.evaluate((element) =>
    element
      .getAnimations()
      .map((animation) => (animation instanceof CSSAnimation ? animation.animationName : ''))
  );

/**
 * Stop the slide in flight, measure the box at each point along it, then
 * let it end. Moved by hand, so the measures do not depend on the clock.
 */
const heightsAlongSlide = (box: Locator): Promise<number[]> =>
  box.evaluate((element, fractions) => {
    const [slide] = element.getAnimations();
    slide.pause();
    const duration = Number(slide.effect?.getComputedTiming().duration);
    const heights = fractions.map((fraction) => {
      slide.currentTime = duration * fraction;

      return element.getBoundingClientRect().height;
    });
    slide.finish();

    return heights;
  }, MEASURED_AT);

/**
 * How much room the box leaves past the focused field's outline, on the two
 * sides where the field reaches the box's edge. Both boxes are read in one
 * frame. Less than nothing, and the box cuts the outline off.
 */
const roomPastFocusOutline = (box: Locator): Promise<{ right: number; bottom: number }> =>
  box.evaluate((clip) => {
    let outlined = document.activeElement;
    while (outlined !== null && getComputedStyle(outlined).outlineStyle === 'none') {
      outlined = outlined.parentElement;
    }
    if (outlined === null || !clip.contains(outlined)) {
      throw new Error('No focus outline is drawn inside the thread');
    }
    const style = getComputedStyle(outlined);
    const reach = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
    const field = outlined.getBoundingClientRect();
    const edge = clip.getBoundingClientRect();

    return { right: edge.right - field.right - reach, bottom: edge.bottom - field.bottom - reach };
  });

test('a thread slides open under its message, and slides shut again', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, toggle, box, reply, field } = await openTopic(browser);

  await test.step('it grows from nothing to the height of its replies', async () => {
    await toggle.click();
    await expect.poll(() => slidesRunning(box)).toEqual(['collapsible-down']);

    const [start, middle, end] = await heightsAlongSlide(box);

    expect(start).toBe(0);
    expect(middle).toBeGreaterThan(start);
    expect(end).toBeGreaterThan(middle);
    await expect(reply).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  await test.step('open, it leaves the reply field’s focus outline whole', async () => {
    await field.click();

    const room = await roomPastFocusOutline(box);

    expect(room.right).toBeGreaterThanOrEqual(0);
    expect(room.bottom).toBeGreaterThanOrEqual(0);
  });

  await test.step('it shrinks back to nothing, its replies drawn until it is gone', async () => {
    await toggle.click();
    await expect.poll(() => slidesRunning(box)).toEqual(['collapsible-up']);
    await expect(reply).toBeVisible();

    const [start, middle, end] = await heightsAlongSlide(box);

    expect(start).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(end);
    await expect(reply).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  await page.context().close();
});

test('a thread waits for its replies before it opens, its button busy', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, toggle, box, reply } = await openTopic(browser);
  const replies = Promise.withResolvers<void>();
  await page.route('**/api/board/messages/*/replies', async (route) => {
    await replies.promise;
    await route.continue();
  });

  await toggle.click();

  await expect(toggle).toHaveAttribute('aria-busy', 'true');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // In the page and shut: a locator that found nothing would count as hidden too.
  await expect(box).toHaveAttribute('data-state', 'closed');
  await expect(box).toBeHidden();

  replies.resolve();

  await expect(reply).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-busy', 'false');
  await page.context().close();
});

test('a thread stays open while replies that did not load are asked for again', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { page, toggle, thread, reply } = await openTopic(browser);
  const secondAnswer = Promise.withResolvers<void>();
  let requests = 0;
  await page.route('**/api/board/messages/*/replies', async (route) => {
    requests += 1;
    if (requests === 1) {
      // Not found is not tried again, so the thread opens on the failure at once.
      await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      return;
    }
    await secondAnswer.promise;
    await route.continue();
  });

  await toggle.click();
  await expect(thread.getByRole('alert')).toHaveText('Replies did not load.');
  await thread.getByRole('button', { name: 'Try again' }).click();

  await expect(thread.getByRole('status', { name: 'Loading replies' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  secondAnswer.resolve();

  await expect(reply).toBeVisible();
  await page.context().close();
});

test('a reader who asked for less motion gets none', async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, toggle, box, reply } = await openTopic(browser);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await toggle.click();
  await expect(reply).toBeVisible();
  expect(await slidesRunning(box)).toEqual([]);

  await toggle.click();
  await expect(reply).toBeHidden();
  await page.context().close();
});
