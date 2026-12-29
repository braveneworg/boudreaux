/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import {
  boardModeratorMenuButton,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardModeratorMenu,
  openBoardPageAs,
} from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * Who can attach video and audio on the board: a moderator lets a member
 * attach, exempts what the member attaches from approval, and takes it all
 * back. The moderator is not an admin.
 *
 * The moderator and the member are stamped users of this run.
 */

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
  moderator = await createStampedUser({ handle: `e2eattmod${STAMP}`, name: 'E2E Mod' });
  member = await createStampedUser({ handle: `e2eattfan${STAMP}`, name: 'E2E Fan' });
  await database.create('boardMember', { userId: moderator.id, role: 'MODERATOR' });
});

test.afterAll(async () => {
  await deleteBoardUsers([moderator, member]);
});

test('a moderator lets a member attach, makes them a super user, and takes it back', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const name = member?.username ?? '';
  const moderatorPage = await openBoardPageAs(browser, moderator);
  const memberPage = await openBoardPageAs(browser, member);

  await test.step('a member cannot attach, and is shown nothing of who can', async () => {
    await gotoBoard(memberPage, ATTACHING_PATH);

    await expect(memberPage.getByText('Only moderators can see who can attach.')).toBeVisible();
    // Its row is in the moderator's menu, and a member has no menu.
    await expect(memberPage.getByRole('link', { name: 'Announcements' })).toBeVisible();
    await expect(boardModeratorMenuButton(memberPage)).toHaveCount(0);
    expect((await memberPage.request.get('/api/board/attaching')).status()).toBe(403);
    expect(await attachesOf(memberPage)).toBe('never');
  });

  await test.step('the moderator reaches who can attach from their menu', async () => {
    await gotoBoard(moderatorPage);
    const menu = await openBoardModeratorMenu(moderatorPage);
    await menu.getByRole('link', { name: 'Who can attach' }).click();

    await expect(
      moderatorPage.getByRole('heading', { level: 2, name: 'Who can attach' })
    ).toBeVisible();
  });

  await test.step('the moderator names the member, whose attachments will be held', async () => {
    await moderatorPage.getByRole('textbox', { name: 'Username' }).fill(`@${name}`);
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(moderatorPage.getByText(`${name} can now attach.`)).toBeVisible();
    await expect(rowOf(moderatorPage, name)).toContainText('What they upload waits for approval');
    expect(await attachesOf(memberPage)).toBe('held');
  });

  await test.step('the moderator makes the member a super user', async () => {
    const exemption = rowOf(moderatorPage, name).getByRole('switch', {
      name: `Make ${name} a super user`,
    });
    await exemption.click();

    await expect(
      moderatorPage.getByText(`${name} is now a super user. What they upload no longer waits.`)
    ).toBeVisible();
    await expect(exemption).toBeChecked();
    await expect(rowOf(moderatorPage, name)).toContainText('Super user: nothing they upload waits');
    expect(await attachesOf(memberPage)).toBe('freely');
  });

  await test.step('the moderator takes the leave back, and the exemption goes with it', async () => {
    await gotoBoard(moderatorPage, ATTACHING_PATH);
    await expect(rowOf(moderatorPage, name)).toContainText('Super user: nothing they upload waits');
    await moderatorPage.getByRole('button', { name: `Stop letting ${name} attach` }).click();
    await confirmBoardQuestion(moderatorPage, 'Stop letting attach');

    await expect(moderatorPage.getByText(`${name} can no longer attach.`)).toBeVisible();
    await expect(rowOf(moderatorPage, name)).toBeHidden();
    expect(await attachesOf(memberPage)).toBe('never');
  });

  await test.step('let attach again, the member is held: the old exemption is gone', async () => {
    await moderatorPage.getByRole('textbox', { name: 'Username' }).fill(name);
    await moderatorPage.getByRole('button', { name: 'Let attach' }).click();

    await expect(rowOf(moderatorPage, name)).toContainText('What they upload waits for approval');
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
