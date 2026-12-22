/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { expect, test } from '../fixtures/base.fixture';
import { database } from '../helpers/e2e-database';
import { openReleaseDeepLink } from '../helpers/release-deep-link';

let e2eRelease1Id: string;

test.beforeAll(async () => {
  const release = await database.get('release', { title: 'E2E Album One' });
  e2eRelease1Id = release.id;
});

/**
 * Volume/mute persist to localStorage (key `boudreaux-player-prefs`) and are
 * applied to every Video.js player on ready. Drive the media element directly
 * (deterministic — no slider drags) and assert the store round-trip.
 */
test.describe('Player volume persistence', () => {
  test('a volume change persists and re-applies after reload', async ({ userPage }) => {
    await openReleaseDeepLink(userPage, e2eRelease1Id);

    // Video.js wraps the <audio> element in a .video-js container div and adds
    // the vjs-tech class to the underlying media element. Scope to the
    // data-vjs-player container to survive DOM restructuring.
    const audio = userPage.locator('[data-vjs-player] audio.vjs-tech');
    await expect(audio).toBeAttached();

    // Setting .volume on the media element fires volumechange, which Video.js
    // relays to the binding — the write path users hit via the volume slider.
    await audio.evaluate((element) => {
      (element as HTMLAudioElement).volume = 0.37;
    });

    await expect
      .poll(async () =>
        userPage.evaluate(() => {
          const raw = localStorage.getItem('boudreaux-player-prefs');
          if (!raw) return null;
          return (JSON.parse(raw) as { state: { volume: number } }).state.volume;
        })
      )
      .toBeCloseTo(0.37, 2);

    await userPage.reload();
    const audioAfterReload = userPage.locator('[data-vjs-player] audio.vjs-tech');
    await expect(audioAfterReload).toBeAttached();

    // The binding applies the stored volume on player ready.
    await expect
      .poll(async () =>
        audioAfterReload.evaluate((element) => (element as HTMLAudioElement).volume)
      )
      .toBeCloseTo(0.37, 2);
  });
});
