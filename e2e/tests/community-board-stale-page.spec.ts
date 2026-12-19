/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { STALE_PAGE_MESSAGE } from '@/lib/utils/stale-server-action';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  deleteBoardUsers,
  expectBoardReady,
  gotoBoard,
  openBoardPageAs,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * A board page left open across a deploy. Every build gives the Server
 * Actions new ids, so the build that is running does not know the id an
 * older page asks for: it refuses the call, and the browser's router throws.
 * The board has to say so and offer the reload, not blame the reader's
 * connection.
 *
 * No second build is needed. The spec makes the page ask for an id no build
 * ever had, and the refusal and what the browser does with it are the real
 * server's and the real router's.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TITLE = `E2E stale page ${STAMP}`;

let member: StampedUser | undefined;

/** An id shaped like the page's own that no build ever gave an action. */
const unknownActionId = (id: string): string => id.slice(0, 2) + '0'.repeat(id.length - 2);

/** Make every Server Action call from the board ask for an action the server does not have. */
const ageThePage = async (page: Page): Promise<void> => {
  await page.route(
    ({ pathname }) => pathname === '/community',
    async (route) => {
      const headers = route.request().headers();
      const actionId = headers['next-action'];
      if (actionId === undefined) {
        await route.fallback();
        return;
      }

      await route.continue({ headers: { ...headers, 'next-action': unknownActionId(actionId) } });
    }
  );
};

const startTopic = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Start a topic' });
  await dialog.getByLabel('Title').fill(TITLE);
  await dialog.getByLabel('Description').fill('Written on a page older than the deploy.');
  await dialog.getByRole('button', { name: 'Create topic' }).click();
};

test.beforeAll(async () => {
  member = await createStampedUser(prisma, { handle: `e2estale${STAMP}`, name: 'E2E Stale' });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [member]);
  await prisma.$disconnect();
});

test('a member whose page is older than the deploy is told to reload, and it works after', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await openBoardPageAs(browser, member);
  await gotoBoard(page);
  await ageThePage(page);

  await test.step('starting a topic says the page is out of date, with a way to reload', async () => {
    const refusal = page.waitForResponse(
      (response) => response.request().headers()['next-action'] !== undefined
    );
    await startTopic(page);

    // The status the owner reported, from the server itself.
    expect((await refusal).status()).toBe(409);
    await expect(page.getByRole('dialog', { name: 'Start a topic' }).getByRole('alert')).toHaveText(
      STALE_PAGE_MESSAGE
    );
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
  });

  await test.step('Reload can be pressed over the dialog, and loads the page again', async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Reload' }).click(),
    ]);

    await expectBoardReady(page);
  });

  await test.step('the topic can be started on the page that was loaded', async () => {
    await startTopic(page);

    await page.waitForURL(/\/community\?topic=[a-f0-9]{24}$/);
    await expect(page.getByRole('heading', { level: 2, name: TITLE })).toBeVisible();
  });

  await page.context().close();
});
