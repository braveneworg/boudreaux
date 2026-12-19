/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * Report abuse on the board: the dialog asks before it sends, sends one
 * report however fast or however late the reader presses again, and puts
 * focus back on the button that asked.
 *
 * Every report here names the reporter themself, which the server refuses:
 * one that went through would write to every admin.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const REFUSAL = 'You cannot report your own account.';

let member: StampedUser | undefined;

const username = (): string => member?.username ?? '';

/** The report dialog, with the reporter's own username written in it. */
const openReport = async (page: Page): Promise<Locator> => {
  await page.getByRole('button', { name: 'Report abuse' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report abuse' });
  await dialog.getByLabel('Username').fill(`@${username()}`);

  return dialog;
};

/** What the dialog asks before it sends. */
const question = (page: Page): Locator =>
  page.getByRole('alertdialog', { name: `Report @${username()} for abuse?` });

/**
 * Count the Server Action calls the board makes, holding each until `gate`
 * settles when one is given.
 *
 * @returns A read of the count so far.
 */
const countBoardActions = async (
  page: Page,
  gate: Promise<void> = Promise.resolve()
): Promise<() => number> => {
  let count = 0;
  await page.route(
    ({ pathname }) => pathname === '/community',
    async (route) => {
      if (route.request().headers()['next-action'] === undefined) {
        await route.fallback();
        return;
      }

      count += 1;
      await gate;
      await route.continue();
    }
  );

  return () => count;
};

test.beforeAll(async () => {
  member = await createStampedUser(prisma, { handle: `e2ereport${STAMP}`, name: 'E2E Report' });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [member]);
  await prisma.$disconnect();
});

test('Report abuse asks, then reaches the site’s abuse report, which refuses a report on yourself', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);
  const dialog = await openReport(page);

  await dialog.getByRole('button', { name: 'Send report' }).click();
  await question(page).getByRole('button', { name: 'Send report' }).click();

  await expect(dialog.getByRole('alert')).toHaveText(REFUSAL);

  await page.context().close();
});

test('a double press on the question sends one report', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);
  const { promise: answered, resolve: letAnswer } = Promise.withResolvers<void>();
  const sent = await countBoardActions(page, answered);
  const dialog = await openReport(page);
  await dialog.getByRole('button', { name: 'Send report' }).click();
  const yes = question(page).getByRole('button', { name: 'Send report' });

  await yes.dblclick();

  // The question stays up, taking no second yes, for as long as the report is on its way.
  await expect(yes).toBeDisabled();
  letAnswer();
  await expect(dialog.getByRole('alert')).toHaveText(REFUSAL);
  await expect(question(page)).toBeHidden();
  expect(sent()).toBe(1);

  await page.context().close();
});

test('a press on the question while it fades out sends nothing more', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);
  // The fade lasts a fifth of a second. Stretched, there is time to press into it,
  // and time for a report it let through to be sent before the count is read.
  await page.addStyleTag({
    content: '[role="alertdialog"] { animation-duration: 3s !important; }',
  });
  const sent = await countBoardActions(page);
  const dialog = await openReport(page);
  await dialog.getByRole('button', { name: 'Send report' }).click();
  const yes = question(page).getByRole('button', { name: 'Send report' });
  await yes.click();
  await expect(question(page)).toHaveAttribute('data-state', 'closed');

  // Forced: the press is meant to land on a button that is no longer taking one.
  await yes.click({ force: true });

  await expect(question(page)).toBeHidden();
  expect(sent()).toBe(1);

  await page.context().close();
});

test('the question puts focus back on the button that asked', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);
  const dialog = await openReport(page);
  const send = dialog.getByRole('button', { name: 'Send report' });

  await test.step('asked with Enter, closed with Escape', async () => {
    await send.focus();
    await page.keyboard.press('Enter');
    await expect(question(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(question(page)).toBeHidden();
    await expect(send).toBeFocused();
  });

  await test.step('asked with a click, then cancelled', async () => {
    await send.click();
    await question(page).getByRole('button', { name: 'Cancel' }).click();

    await expect(question(page)).toBeHidden();
    await expect(send).toBeFocused();
  });

  await test.step('asked with a click, and the report refused', async () => {
    await send.click();
    await question(page).getByRole('button', { name: 'Send report' }).click();

    await expect(dialog.getByRole('alert')).toHaveText(REFUSAL);
    await expect(send).toBeFocused();
  });

  await page.context().close();
});
