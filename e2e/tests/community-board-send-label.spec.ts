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
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator } from '@playwright/test';

/**
 * The composer's Send button, at both of its sizes: its letters stand in
 * the middle of the button, with as much of the button over them as under
 * them. They had 4px over them and 12px under on a phone, and 12px and
 * 19px from `md` up.
 *
 * The label's face comes from the CDN, which no spec may depend on, so the
 * letters themselves are not measured here. The box the text takes is: it
 * is the same height whichever face is drawn, and where the letters are in
 * it is a property of the face ({@link CAPITALS_OVER_TEXT_MIDDLE}).
 *
 * The member is a stamped user of this run and posts nothing.
 */

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E send label ${STAMP}`;

/** Below `md`, where Send is the small button under the field. */
const PHONE = { width: 390, height: 844 };
/** From `md` up, where Send is the large button beside the field. */
const WIDE = { width: 1280, height: 800 };
/**
 * How far over the middle of its text box the cutout face draws its
 * letters, as a share of the font size. The box runs 0.8 over the baseline
 * and 0.2 under it; the letters are all capitals, 0.7 tall, and stand on
 * the baseline. So the text box belongs this far under the button's middle:
 * 1px on a phone and 1.5px from `md` up.
 */
const CAPITALS_OVER_TEXT_MIDDLE = 0.05;
/** How far rounding may put a middle from where it belongs. The fault was 4px and 3.5px. */
const ROUNDING = 1;

interface SendButtonInside {
  fontSize: number;
  /** How far under the middle of the button the middle of the label's text box is. */
  textUnderMiddle: number;
  /** The same for the arrow beside the label. */
  arrowUnderMiddle: number;
}

/**
 * Where the label and the arrow are in the button, read in one frame. From
 * `md` up the button is turned two degrees, and a turned box reports the
 * upright box around it, so it is measured straight: at once, since the
 * button would otherwise take its transition's time to turn.
 */
const readSendButtonInside = (send: Locator): Promise<SendButtonInside> =>
  send.evaluate((button) => {
    button.style.transition = 'none';
    button.style.rotate = 'none';
    const text = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
    const arrow = button.querySelector('svg');
    if (!text || !arrow) throw new Error('Send has no label or no arrow');

    const textRange = document.createRange();
    textRange.selectNodeContents(text);
    const textBox = textRange.getBoundingClientRect();
    if (textBox.height === 0) throw new Error('The label of Send takes no room');

    const middleOf = ({ top, bottom }: DOMRect): number => (top + bottom) / 2;
    const middle = middleOf(button.getBoundingClientRect());

    return {
      fontSize: Number.parseFloat(getComputedStyle(button).fontSize),
      textUnderMiddle: middleOf(textBox) - middle,
      arrowUnderMiddle: middleOf(arrow.getBoundingClientRect()) - middle,
    };
  });

let member: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2esendlab${STAMP}`, name: 'E2E Send Label' });
  topicId = await seedBoardTopic({
    creatorId: member.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: member.id, text: `Who has the setlist, run ${STAMP}?` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

for (const [where, size] of [
  ['on a phone', PHONE],
  ['beside the field', WIDE],
] as const) {
  test(`${where}, the letters of Send stand in the middle of the button`, async ({ browser }) => {
    const page = await openBoardPageAs(browser, member);
    await page.setViewportSize(size);
    await gotoBoard(page, boardTopicPath(topicId));
    const send = page.getByRole('button', { name: 'Send', exact: true });
    await expect(send).toBeVisible();

    const inside = await readSendButtonInside(send);

    expect(
      Math.abs(inside.textUnderMiddle - CAPITALS_OVER_TEXT_MIDDLE * inside.fontSize)
    ).toBeLessThanOrEqual(ROUNDING);
    // The arrow is level with the label, as it was.
    expect(Math.abs(inside.arrowUnderMiddle - inside.textUnderMiddle)).toBeLessThanOrEqual(
      ROUNDING
    );

    await page.context().close();
  });
}
