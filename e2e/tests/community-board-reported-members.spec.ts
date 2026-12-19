/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../fixtures/base.fixture';
import {
  BOARD_E2E_DATABASE_URL,
  BOARD_LONG_AGO,
  boardTopicPath,
  confirmBoardQuestion,
  deleteBoardUsers,
  gotoBoard,
  openBoardPageAs,
  seedBoardTopic,
} from '../helpers/board';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';

/**
 * The admin's list of members reported for abuse, at
 * /admin/community/reported-members: an admin finds a reported member,
 * removes them from the message board, and lets them back.
 *
 * The members are stamped users of this run, and the report is stored as a
 * sent one would be: sending it through the board would write to every
 * admin. The admin is the seeded one: nothing here changes their own state.
 */

const prisma = new PrismaClient({ datasourceUrl: BOARD_E2E_DATABASE_URL });

const STAMP = randomUUID().slice(0, 8);
const TOPIC_TITLE = `E2E tape trade ${STAMP}`;
const REPORTED_MEMBERS_PATH = '/admin/community/reported-members';
const REMOVED_NOTICE = 'You were removed from the message board. You can still read it.';

let reporter: StampedUser | undefined;
let reported: StampedUser | undefined;
let topicId = '';

test.beforeAll(async () => {
  reporter = await createStampedUser(prisma, {
    handle: `e2ereporter${STAMP}`,
    name: 'E2E Reporter',
  });
  reported = await createStampedUser(prisma, {
    handle: `e2ereported${STAMP}`,
    name: 'E2E Reported',
  });
  // Long ago, so the row never tops the list another worker reads.
  await prisma.abuseReport.create({
    data: { reporterId: reporter.id, reportedUserId: reported.id, createdAt: BOARD_LONG_AGO },
  });
  topicId = await seedBoardTopic(prisma, {
    creatorId: reporter.id,
    title: TOPIC_TITLE,
    messages: [{ authorId: reporter.id, text: `Dubs for dubs, run ${STAMP}.` }],
  });
});

test.afterAll(async () => {
  // Deleting the users takes the report with them.
  await deleteBoardUsers(prisma, [reporter, reported]);
  await prisma.$disconnect();
});

test('an admin removes a reported member from the board, and lets them back', async ({
  adminPage,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = reported?.username ?? '';
  const memberPage = await openBoardPageAs(browser, reported);
  const row = adminPage
    .getByRole('list', { name: 'Reported members' })
    .getByRole('listitem')
    .filter({ hasText: name });

  await test.step('the member can write on the board', async () => {
    await gotoBoard(memberPage, boardTopicPath(topicId));

    await expect(memberPage.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
  });

  await test.step('the admin finds them by name, with their report', async () => {
    await adminPage.goto(REPORTED_MEMBERS_PATH);
    await expect(
      adminPage.getByRole('heading', { level: 1, name: 'Reported members' })
    ).toBeVisible();
    await expect(
      adminPage.locator('[data-hydrated="true"]').filter({
        has: adminPage.getByRole('searchbox', { name: 'Search reported members' }),
      })
    ).toBeVisible();
    await adminPage.getByRole('searchbox', { name: 'Search reported members' }).fill(name);

    await expect(row).toContainText('1 report');
    await expect(row.getByText('Removed from the board')).toBeHidden();
  });

  await test.step('the admin removes them, and they can no longer write', async () => {
    await row.getByRole('button', { name: `Remove ${name} from the board` }).click();
    await confirmBoardQuestion(adminPage, 'Remove from the board');

    await expect(adminPage.getByText(`${name} is removed from the board.`)).toBeVisible();
    await expect(row.getByText('Removed from the board')).toBeVisible();

    await gotoBoard(memberPage, boardTopicPath(topicId));
    await expect(memberPage.getByText(REMOVED_NOTICE)).toBeVisible();
  });

  await test.step('the admin lets them back, and they can write again', async () => {
    await row.getByRole('button', { name: `Let ${name} back on the board` }).click();

    await expect(adminPage.getByText(`${name} is back on the board.`)).toBeVisible();
    await expect(row.getByText('Removed from the board')).toBeHidden();

    await gotoBoard(memberPage, boardTopicPath(topicId));
    await expect(memberPage.getByRole('textbox', { name: `Message ${TOPIC_TITLE}` })).toBeVisible();
    await expect(memberPage.getByText(REMOVED_NOTICE)).toBeHidden();
  });

  await memberPage.context().close();
});

test('someone who is not an admin gets neither the page nor its list', async ({ userPage }) => {
  await userPage.goto(REPORTED_MEMBERS_PATH);

  // One of two refusals, and which depends on the session cookie's cache:
  // once it holds the role the proxy answers 403 before any page renders,
  // and until then the admin layout's gate refuses into the error boundary.
  await expect(
    userPage
      .getByText('Forbidden')
      .or(userPage.getByRole('heading', { name: 'Something went wrong' }))
  ).toBeVisible();
  expect((await userPage.request.get('/api/admin/reported-users')).status()).toBe(403);
});
