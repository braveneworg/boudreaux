/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect } from '@playwright/test';

import type { Page } from '@playwright/test';

/** Accessible name of the video form's primary-artist combobox. */
const PRIMARY_ARTIST_LABEL = 'Artist / Creator';

/**
 * Pick the video form's primary artist: open the "Artist / Creator" list,
 * type `name` and press the option that carries it. Returns once the pick is
 * over, which is when the combobox has focus again.
 *
 * The list stays on the page for its 150 ms fade, and Radix hands focus back
 * to the combobox only after it is gone. A press on another popover's
 * trigger that lands between the two opens that popover and loses it at
 * once: the returning focus counts as focus outside it
 * (`docs/lessons/e2e-playwright/
 * a-closed-popover-hands-focus-back-after-it-is-gone.md`).
 */
export const pickPrimaryArtist = async (page: Page, name: string): Promise<void> => {
  const trigger = page.getByRole('combobox', { name: PRIMARY_ARTIST_LABEL });
  await trigger.click();
  await page.getByPlaceholder('Search artists…').first().fill(name);
  const option = page.getByRole('option', { name });
  await expect(option).toBeVisible({ timeout: 5_000 });
  await option.click();
  await expect(trigger).toBeFocused();
};
