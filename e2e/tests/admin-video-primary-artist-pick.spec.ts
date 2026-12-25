/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect, test } from '../fixtures/base.fixture';
import { pickPrimaryArtist } from '../helpers/video-primary-artist';

/**
 * What `pickPrimaryArtist` promises the specs that call it: when it returns,
 * the pick is over. `admin-video-form.spec.ts` and
 * `admin-video-artist-review.spec.ts` press "Featured artists" straight after
 * it, and a press that lands before the pick is over can lose the featured
 * list
 * (`docs/lessons/e2e-playwright/
 * a-closed-popover-hands-focus-back-after-it-is-gone.md`).
 */
test.describe('Admin video form — primary artist pick', () => {
  test('the list is gone and focus is on the combobox when pickPrimaryArtist returns', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/videos/new');

    await pickPrimaryArtist(adminPage, 'Test Artist One');

    // One read, no retry. The list stays on the page for its 150 ms fade and
    // only then hands focus back to its combobox, so a helper that returned at
    // the press would still find the list here and focus inside it.
    const afterPick = await adminPage.evaluate(() => ({
      listsOnPage: document.querySelectorAll('[data-slot="popover-content"]').length,
      focusedControl: document.activeElement?.getAttribute('role') ?? null,
      focusedText: document.activeElement?.textContent ?? null,
    }));
    expect(afterPick).toEqual({
      listsOnPage: 0,
      focusedControl: 'combobox',
      focusedText: 'Test Artist One',
    });
  });
});
