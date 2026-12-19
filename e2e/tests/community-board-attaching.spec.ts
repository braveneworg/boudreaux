/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * Who can attach video and audio on the board: a moderator lets a member
 * attach and takes that back, and an admin, and only an admin, exempts what
 * the member attaches from approval.
 *
 * The moderator and the member are stamped users of this run. The admin is
 * the seeded one: nothing here changes their own state.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const ATTACHING_PATH = '/community?view=attaching';

let moderator: StampedUser | undefined;
let member: StampedUser | undefined;

/** How the board says the page's reader attaches: never, held or freely. */
const attachesOf = async (page: Page): Promise<unknown> => {
  const response = await page.request.get('/api/board/viewer');
  const { viewer } = await response.json();

  return viewer?.attaches;
};

/** The member's row among those who can attach, on a moderator's page. */
const rowOf = (page: Page, username: string): Locator =>
  page
    .getByRole('list', { name: 'Members who can attach' })
    .getByRole('listitem')
    .filter({ hasText: username });

test.beforeAll(async () => {
  moderator = await createStampedUser(prisma, { handle: `e2eattmod${STAMP}`, name: 'E2E Mod' });
  member = await createStampedUser(prisma, { handle: `e2eattfan${STAMP}`, name: 'E2E Fan' });
  await prisma.boardMember.create({ data: { userId: moderator.id, role: 'MODERATOR' } });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [moderator, member]);
  await prisma.$disconnect();
});

test('a moderator lets a member attach, an admin exempts them, and it is taken back', async ({
  adminPage,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = member?.username ?? '';
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const memberPage = await openBoardPageAs(browser, member);

  await test.step('a member cannot attach, and is shown nothing of who can', async () => {
    await gotoBoard(memberPage, ATTACHING_PATH);

    await expect(memberPage.getByText('Only moderators can see who can attach.')).toBeVisible();
    await expect(memberPage.getByRole('link', { name: 'Announcements' })).toBeVisible();
    await expect(memberPage.getByRole('link', { name: 'Who can attach' })).toHaveCount(0);
    expect((await memberPage.request.get('/api/board/attaching')).status()).toBe(403);
    expect(await attachesOf(memberPage)).toBe('never');
  });

  await test.step('the moderator reaches who can attach from the side panel', async () => {
    await gotoBoard(moderatorPage);
    await moderatorPage.getByRole('link', { name: 'Who can attach' }).click();

    await expect(
      moderatorPage.getByRole('heading', { level: 2, name: 'Who can attach' })
    ).toBeVisible();
  });

  await test.step('the moderator names the member, whose attachments will be held', async () => {
    await moderatorPage.getByRole('textbox', { name: 'Username' }).fill(`@${name}`);
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(moderatorPage.getByText(`${name} can now attach.`)).toBeVisible();
    await expect(rowOf(moderatorPage, name)).toContainText('Held for approval');
    expect(await attachesOf(memberPage)).toBe('held');
  });

  await test.step('a moderator who is not an admin has no way to exempt them', async () => {
    await expect(
      rowOf(moderatorPage, name).getByRole('button', { name: `Stop letting ${name} attach` })
    ).toBeVisible();
    await expect(rowOf(moderatorPage, name).getByRole('switch')).toHaveCount(0);
  });

  await test.step('the admin exempts the member from approval', async () => {
    await gotoBoard(adminPage, ATTACHING_PATH);
    const exemption = rowOf(adminPage, name).getByRole('switch', {
      name: `Exempt ${name} from approval`,
    });
    await exemption.click();

    await expect(
      adminPage.getByText(`What ${name} attaches no longer waits for approval.`)
    ).toBeVisible();
    await expect(exemption).toBeChecked();
    await expect(rowOf(adminPage, name)).toContainText('Exempt from approval');
    expect(await attachesOf(memberPage)).toBe('freely');
  });

  await test.step('the moderator takes the leave back, and the exemption goes with it', async () => {
    await gotoBoard(moderatorPage, ATTACHING_PATH);
    await expect(rowOf(moderatorPage, name)).toContainText('Exempt from approval');
    await moderatorPage.getByRole('button', { name: `Stop letting ${name} attach` }).click();
    await confirmBoardQuestion(moderatorPage, 'Stop letting attach');

    await expect(moderatorPage.getByText(`${name} can no longer attach.`)).toBeVisible();
    await expect(rowOf(moderatorPage, name)).toBeHidden();
    expect(await attachesOf(memberPage)).toBe('never');
  });

  await test.step('let attach again, the member is held: the old exemption is gone', async () => {
    await moderatorPage.getByRole('textbox', { name: 'Username' }).fill(name);
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(rowOf(moderatorPage, name)).toContainText('Held for approval');
    expect(await attachesOf(memberPage)).toBe('held');
  });

  await moderatorPage.context().close();
  await memberPage.context().close();
});

test('the moderator is told why a user cannot be let attach', async ({ browser }) => {
  const moderatorPage = await openBoardPageAs(browser, moderator);
  await gotoBoard(moderatorPage, ATTACHING_PATH);
  const username = moderatorPage.getByRole('textbox', { name: 'Username' });

  await test.step('a username nobody has', async () => {
    await username.fill(`nobody${STAMP}`);
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(moderatorPage.getByText('No user has that username.')).toBeVisible();
  });

  await test.step('a moderator, who can attach already', async () => {
    await username.fill(moderator?.username ?? '');
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(
      moderatorPage.getByText('That user is a moderator, who can already attach.')
    ).toBeVisible();
  });

  await moderatorPage.context().close();
});
