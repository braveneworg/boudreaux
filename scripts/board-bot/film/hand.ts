/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { Locator, Page } from '@playwright/test';

/** Somebody at the page, at the speed of somebody. */
export interface Hand {
  /** Moves to something, waits a moment and presses it. */
  press: (target: Locator) => Promise<void>;
  /** Moves to something and stays there. */
  point: (target: Locator) => Promise<void>;
  /** Writes where the caret is, a letter at a time. */
  write: (text: string) => Promise<void>;
  /** Scrolls the box something is in by so many pixels, smoothly. */
  scroll: (content: Locator, by: number) => Promise<void>;
  rest: (ms: number) => Promise<void>;
}

interface Point {
  x: number;
  y: number;
}

const GLIDE_STEPS = 24;
const GLIDE_STEP_MS = 14;
const BEFORE_PRESS_MS = 220;
const AFTER_PRESS_MS = 450;
const LETTER_MS = 38;
const SCROLL_MS = 900;

/** Slow at both ends, as an arm is. */
const eased = (part: number): number => part * part * (3 - 2 * part);

export const handOf = (page: Page, isTouch: boolean): Hand => {
  let at: Point = { x: 640, y: 360 };

  const rest = (ms: number): Promise<void> => page.waitForTimeout(ms);

  /** Where something is on the page, and where on it to press. */
  const placeOf = async (target: Locator): Promise<{ box: Point; offset: Point }> => {
    await target.waitFor();
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error('What to point at is not on the page');
    // A long link or field is pressed near its start, where its words are.
    return { box, offset: { x: Math.min(box.width / 2, 140), y: box.height / 2 } };
  };

  const centreOf = async (target: Locator): Promise<Point> => {
    const { box, offset } = await placeOf(target);
    return { x: box.x + offset.x, y: box.y + offset.y };
  };

  const glide = async (to: Point): Promise<void> => {
    if (isTouch) return;
    const from = at;
    for (let step = 1; step <= GLIDE_STEPS; step += 1) {
      const part = eased(step / GLIDE_STEPS);
      await page.mouse.move(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
      await rest(GLIDE_STEP_MS);
    }
    at = to;
  };

  return {
    rest,
    point: async (target) => glide(await centreOf(target)),
    press: async (target) => {
      await glide(await centreOf(target));
      await rest(BEFORE_PRESS_MS);
      // Asked for again: a list that was still opening has moved under the pointer.
      const { offset } = await placeOf(target);
      if (isTouch) await target.tap();
      else await target.click({ position: offset });
      await rest(AFTER_PRESS_MS);
    },
    write: (text) => page.keyboard.type(text, { delay: LETTER_MS }),
    scroll: async (content, by) => {
      await content.evaluate((element, top) => {
        let box: Element | null = element;
        while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
        box?.scrollBy({ top, behavior: 'smooth' });
      }, by);
      await rest(SCROLL_MS);
    },
  };
};
