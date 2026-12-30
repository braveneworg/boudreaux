/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect, test } from '../fixtures/base.fixture';
import {
  boardModeratorMenu,
  boardModeratorMenuBox,
  boardModeratorMenuButton,
  boardModeratorMenuSlides,
  gotoBoard,
} from '../helpers/board';

import type { Locator } from '@playwright/test';

/**
 * A moderator's menu slides open and shut at its button. The slide is a CSS
 * animation, which is the browser's, so it is proved here and not in a unit
 * spec. Where the menu is and what room it takes is in
 * `community-board-moderator-menu.spec.ts`.
 *
 * Every test only reads the board as the seeded admin, so they may share it.
 */

/** A window with room for every row of the menu. */
const ROOMY = { width: 1440, height: 1000 };

/**
 * Slow enough that a slide is still in flight when a test reaches it. A
 * test stops the slide and moves it by hand, so none waits this long.
 */
const SLOW_SLIDE = '[data-slot="collapsible-content"] { animation-duration: 60s !important; }';

/** How far into a slide its box is measured: its start, its middle, and all but its end. */
const MEASURED_AT = [0, 0.5, 0.99];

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

test('the menu slides open, and slides shut at the next press', async ({ adminPage }) => {
  await adminPage.setViewportSize(ROOMY);
  await gotoBoard(adminPage);
  await adminPage.addStyleTag({ content: SLOW_SLIDE });
  const button = boardModeratorMenuButton(adminPage);
  const box = boardModeratorMenuBox(adminPage);
  const lastRow = boardModeratorMenu(adminPage).getByRole('link', { name: 'Reported members' });

  await test.step('it grows from nothing to the height of its rows', async () => {
    await button.click();
    await expect.poll(() => boardModeratorMenuSlides(adminPage)).toEqual(['collapsible-down']);

    const [start, middle, end] = await heightsAlongSlide(box);

    expect(start).toBe(0);
    expect(middle).toBeGreaterThan(start);
    expect(end).toBeGreaterThan(middle);
    await expect(lastRow).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  await test.step('it shrinks back to nothing, its rows drawn until it is gone', async () => {
    await button.click();
    await expect.poll(() => boardModeratorMenuSlides(adminPage)).toEqual(['collapsible-up']);

    const [start, middle, end] = await heightsAlongSlide(box);

    expect(start).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(end);
    await expect(lastRow).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});

test('a reader who asked for less motion gets no slide', async ({ adminPage }) => {
  await adminPage.emulateMedia({ reducedMotion: 'reduce' });
  await adminPage.setViewportSize(ROOMY);
  await gotoBoard(adminPage);

  // Pressed here and not through the helper, which waits a slide out: one
  // that ran would be over before it was looked for.
  await boardModeratorMenuButton(adminPage).click();

  await expect(
    boardModeratorMenu(adminPage).getByRole('link', { name: 'Reported members' })
  ).toBeVisible();
  expect(await boardModeratorMenuSlides(adminPage)).toEqual([]);
});
