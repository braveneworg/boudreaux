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
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The language filter as a member meets it: a warning on the message board
 * that keeps what they wrote, and a message in red under the field on their
 * profile. Which words it blocks is `language-filter.spec.ts`'s.
 */

const STAMP = randomUUID().slice(0, 8);
/** As in `src/test-utils/blocked-words.ts`: encoded, so that no spec spells one out. */
const SLUR = atob('c2x1dA==');
const SWEARING = atob('RnVja2luZw==');
const WARNING = 'Your post wasn’t sent';

let member: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2elang${STAMP}`, name: 'E2E Language' });
  topicId = await seedBoardTopic({
    creatorId: member.id,
    title: `E2E language ${STAMP}`,
    messages: [{ authorId: member.id, text: `First line, run ${STAMP}.` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers([member]);
});

for (const [screen, viewport] of [
  ['a desktop', { width: 1280, height: 800 }],
  ['a phone', { width: 390, height: 844 }],
] as const) {
  test(`a blocked word in a message is warned of on ${screen}, and can be changed`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const page = await openBoardPageAs(browser, member);
    await page.setViewportSize(viewport);
    await gotoBoard(page, boardTopicPath(topicId));
    const field = page.getByRole('textbox', { name: /^Message/ }).first();
    const line = `${SWEARING} great show ${screen}, run ${STAMP}`;

    await writeInBoardEditor(page, field, `${line} ${SLUR}`);
    await page.getByRole('button', { name: 'Send' }).click();

    const warning = page.getByRole('alertdialog', { name: WARNING });
    await expect(warning).toContainText(`“${SLUR}”`);
    await warning.getByRole('button', { name: 'Change it' }).click();
    await expect(warning).toBeHidden();
    await expect(field).toContainText(`${line} ${SLUR}`);
    await expect(field).toBeFocused();

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(line);
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(boardMessageRow(page, line)).toBeVisible();
    await page.context().close();
  });
}

test('a blocked username and name are refused in red beside the field', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await page.goto('/profile');

  await test.step('the username', async () => {
    await page.getByRole('button', { name: 'Edit Username' }).click();
    await page.locator('input[name="username"]').fill(`Big${SLUR}${STAMP}`);
    await page.locator('input[name="confirmUsername"]').fill(`Big${SLUR}${STAMP}`);
    await page.getByRole('button', { name: 'Save Username' }).click();

    await expect(
      page.getByText('That is considered hate speech, so it isn’t allowed.')
    ).toBeVisible();
  });

  await test.step('the first name', async () => {
    const firstName = page.locator('input[name="firstName"]');
    await firstName.fill(SLUR);
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(firstName).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByText('That is considered hate speech, so it isn’t allowed.')
    ).toHaveCount(2);
  });
  await page.context().close();
});
