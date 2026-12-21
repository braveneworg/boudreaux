/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { expect, test } from '../../fixtures/base.fixture';
import { createStampedUser, newStampedUserContext } from '../../helpers/stamped-user';

// Always the local Docker MongoDB: never a URL from `.env*` or `DATABASE_URL`.
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0';

// No SMS opt-in: the announcements spec counts the users who can be texted.
const SAVED = {
  phone: '555-123-4567',
  addressLine1: '1 Main St',
  addressLine2: 'Apt 2',
  city: 'Austin',
  state: 'TX',
  zipCode: '78701',
  country: 'US',
  allowEmailNotifications: true,
};

// The client session never held these fields, so the form once loaded them empty and
// saved them back empty.
test('saving one profile field keeps the phone, address and email opt-in', async ({ browser }) => {
  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  const handle = `profile-${randomUUID()}`;
  const user = await createStampedUser(prisma, { handle, name: 'Sam Reed' });
  try {
    await prisma.user.update({ where: { id: user.id }, data: SAVED });
    const context = await newStampedUserContext(browser, user);
    const page = await context.newPage();
    await page.goto('/profile');
    const firstName = page.locator('input[name="firstName"]');
    await expect(firstName).toHaveValue('Sam', { timeout: 15_000 });

    await firstName.fill('Alex');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByText('Your profile has been updated successfully.')).toBeVisible({
      timeout: 10_000,
    });

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored).toMatchObject({ ...SAVED, firstName: 'Alex', lastName: 'Reed' });
    await context.close();
  } finally {
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.user.deleteMany({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
