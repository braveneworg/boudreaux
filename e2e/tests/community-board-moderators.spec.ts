/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Page } from '@playwright/test';

/**
 * The admin's side of the board: at /admin/community/moderators an admin
 * makes a member a moderator and takes the role back, and lets a member who
 * was removed from the board back on it.
 *
 * The members are stamped users of this run. The admin is the seeded one:
 * nothing here changes their own state.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E zine swap ${STAMP}`;
const MODERATORS_PATH = '/admin/community/moderators';
const REMOVED_NOTICE = 'You were removed from the message board. You can still read it.';

/** The page's controls, once they answer a click. */
const controls = (page: Page) =>
  page.locator('[data-hydrated="true"]').filter({ hasText: 'Moderators' });

let helper: StampedUser | undefined;
let removed: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  helper = await createStampedUser(prisma, { handle: `e2ehelper${STAMP}`, name: 'E2E Helper' });
  removed = await createStampedUser(prisma, { handle: `e2eremoved${STAMP}`, name: 'E2E Removed' });
  await prisma.boardMember.create({ data: { userId: removed.id, removedAt: new Date() } });
  topicId = await seedBoardTopic(prisma, {
    creatorId: helper.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: helper.id, text: `Bring your doubles, run ${STAMP}.` }],
  });
});

test.afterAll(async () => {
  await deleteBoardUsers(prisma, [helper, removed]);
  await prisma.$disconnect();
});

test('an admin makes a member a moderator, and takes the role back', async ({
  adminPage,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = helper?.username ?? '';
  const helperPage = await openBoardPageAs(browser, helper);
  const queueLink = helperPage.getByRole('link', { name: /^Awaiting approval, \d+ messages?$/ });
  const moderators = adminPage.getByRole('list', { name: 'Moderators' });

  await test.step('a member has no queue of held messages', async () => {
    await gotoBoard(helperPage);

    await expect(queueLink).toBeHidden();
  });

  await test.step('the admin reaches the moderators from the board', async () => {
    await gotoBoard(adminPage);
    await adminPage.getByRole('link', { name: 'Moderators and removed members' }).click();

    await expect(
      adminPage.getByRole('heading', { level: 1, name: 'Board moderators' })
    ).toBeVisible();
  });

  await test.step('the admin names them, and they are listed', async () => {
    await expect(controls(adminPage)).toBeVisible();
    await adminPage.getByLabel('Username').fill(`@${name}`);
    await adminPage.getByRole('button', { name: 'Make moderator' }).click();

    await expect(adminPage.getByText(`${name} is now a moderator.`)).toBeVisible();
    await expect(moderators.getByText(name, { exact: true })).toBeVisible();
  });

  await test.step('they now find the messages awaiting approval', async () => {
    await gotoBoard(helperPage);

    await expect(queueLink).toBeVisible();
  });

  await test.step('the admin takes the role back, and the queue is gone', async () => {
    await adminPage.getByRole('button', { name: `Remove ${name} as a moderator` }).click();
    await confirmBoardQuestion(adminPage, 'Remove moderator');
    await expect(adminPage.getByText(`${name} is no longer a moderator.`)).toBeVisible();
    await expect(moderators.getByText(name, { exact: true })).toBeHidden();

    await gotoBoard(helperPage);
    await expect(queueLink).toBeHidden();
  });

  await helperPage.context().close();
});

test('an admin lets a removed member back on the board', async ({ adminPage, browser }) => {
  test.setTimeout(120_000);
  const name = removed?.username ?? '';
  const memberPage = await openBoardPageAs(browser, removed);

  await test.step('the removed member cannot write', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));

    await expect(memberPage.getByText(REMOVED_NOTICE)).toBeVisible();
  });

  await test.step('the admin finds them among the removed, and lets them back', async () => {
    await adminPage.goto(MODERATORS_PATH);
    const row = adminPage
      .getByRole('list', { name: 'Removed from the board' })
      .getByRole('listitem')
      .filter({ hasText: name });
    await expect(controls(adminPage)).toBeVisible();
    await row.getByRole('button', { name: `Let ${name} back on the board` }).click();

    await expect(adminPage.getByText(`${name} is back on the board.`)).toBeVisible();
    await expect(row).toBeHidden();
  });

  await test.step('they can write again', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));

    await expect(memberPage.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
    await expect(memberPage.getByText(REMOVED_NOTICE)).toBeHidden();
  });

  await memberPage.context().close();
});
