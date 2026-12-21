/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../../fixtures/base.fixture';
import { database } from '../../helpers/e2e-database';
import { createStampedUser, newStampedUserContext } from '../../helpers/stamped-user';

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
  const handle = `profile-${randomUUID()}`;
  const user = await createStampedUser({ handle, name: 'Sam Reed' });
  try {
    await database.update('user', { _id: user.id }, SAVED);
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

    const stored = await database.get('user', { _id: user.id });
    expect(stored).toMatchObject({ ...SAVED, firstName: 'Alex', lastName: 'Reed' });
    await context.close();
  } finally {
    await database.purge('user', { _id: user.id });
  }
});
