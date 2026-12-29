/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { startTopic } from '../../scripts/board-bot/browser/topic-form';
import { expect, test } from '../fixtures/base.fixture';
import { deleteBoardUsers, gotoBoard, openBoardPageAs } from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The board bot starts its topics through the site's own dialog
 * (ADR-0042), so a change to that dialog can stop the bot with every unit
 * spec green. Here its form driver starts a topic on the site as it is.
 */

const STAMP = randomUUID().slice(0, 8);

let member: StampedUser | undefined;

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2ebotform${STAMP}`, name: 'E2E Bot Form' });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

test("the bot's form driver starts a topic in the last category of the list", async ({
  browser,
}) => {
  const title = `E2E started as the bot starts one ${STAMP}`;
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);

  await startTopic(page, {
    title,
    description: 'Written as the bot writes one.',
    category: 'RADIO_AND_CHARTS',
    tags: ['radio', 'charts'],
  });

  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Radio & Charts, show its topics' }).first()
  ).toBeVisible();
});
