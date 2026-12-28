/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import { confirmBoardQuestion, deleteBoardUsers } from '../helpers/board';
import { database } from '../helpers/e2e-database';
import { createStampedUser } from '../helpers/stamped-user';

import type { StampedUser } from '../helpers/stamped-user';
import type { Locator, Page } from '@playwright/test';

/**
 * The admin's list of users, at /admin/users: an admin finds a user by
 * username or email and makes them an admin.
 *
 * The users are stamped users of this run: the role is never changed on a
 * seeded user, whom other specs sign in as. The admin is the seeded one:
 * nothing here changes their own state.
 */

const STAMP = randomUUID().slice(0, 8);
const USERS_PATH = '/admin/users';

// The tests share the users seeded below, so the file keeps to one worker.
test.describe.configure({ mode: 'default' });

let member: StampedUser | undefined;
let banned: StampedUser | undefined;

const openUsers = async (page: Page): Promise<void> => {
  await page.goto(USERS_PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
  // The search field is in the server markup before its handler is attached.
  await expect(
    page.locator('[data-hydrated="true"]').filter({
      has: page.getByRole('searchbox', { name: 'Search users' }),
    })
  ).toBeVisible();
};

const rowOf = (page: Page, text: string): Locator =>
  page.getByRole('list', { name: 'Users' }).getByRole('listitem').filter({ hasText: text });

test.beforeAll(async () => {
  member = await createStampedUser({ handle: `e2enewadmin${STAMP}`, name: 'E2E New Admin' });
  banned = await createStampedUser({ handle: `e2ebanned${STAMP}`, name: 'E2E Banned' });
  await database.update('user', { _id: banned.id }, { banned: true });
});

test.afterAll(async () => {
  await deleteBoardUsers([member, banned]);
});

test('an admin finds a user by email and makes them an admin', async ({ adminPage }) => {
  const name = member?.username ?? '';
  const row = rowOf(adminPage, name);

  await test.step('the admin finds the user, who is not an admin', async () => {
    await openUsers(adminPage);
    await adminPage
      .getByRole('searchbox', { name: 'Search users' })
      .fill(`${name}@EXAMPLE.invalid`);

    await expect(row).toHaveCount(1);
    await expect(row.getByText('Admin', { exact: true })).toHaveCount(0);
  });

  await test.step('the admin makes them an admin, and the row says so', async () => {
    await row.getByRole('button', { name: `Make ${name} an admin` }).click();
    await expect(
      adminPage.getByRole('alertdialog', { name: `Make ${name} an admin?` })
    ).toBeVisible();
    await confirmBoardQuestion(adminPage, 'Make admin');

    await expect(adminPage.getByText(`${name} is now an admin.`)).toBeVisible();
    await expect(row.getByText('Admin', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: `Make ${name} an admin` })).toHaveCount(0);
  });

  await test.step('the role is stored, and still shown after a reload', async () => {
    expect((await database.get('user', { _id: member?.id ?? '' })).role).toBe('admin');

    await openUsers(adminPage);
    await adminPage.getByRole('searchbox', { name: 'Search users' }).fill(name);

    await expect(row.getByText('Admin', { exact: true })).toBeVisible();
  });
});

test('a banned user is shown as banned, with no way to make them an admin', async ({
  adminPage,
}) => {
  const name = banned?.username ?? '';
  const row = rowOf(adminPage, name);

  await openUsers(adminPage);
  await adminPage.getByRole('searchbox', { name: 'Search users' }).fill(name);

  await expect(row.getByText('Banned', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: `Make ${name} an admin` })).toHaveCount(0);
});

test('someone who is not an admin gets neither the page nor its list', async ({ userPage }) => {
  await userPage.goto(USERS_PATH);

  // One of two refusals, and which depends on the session cookie's cache:
  // once it holds the role the proxy answers 403 before any page renders,
  // and until then the admin layout's gate refuses into the error boundary.
  await expect(
    userPage
      .getByText('Forbidden')
      .or(userPage.getByRole('heading', { name: 'Something went wrong' }))
  ).toBeVisible();
  expect((await userPage.request.get('/api/admin/users')).status()).toBe(403);
});
