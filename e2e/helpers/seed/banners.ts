/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TEST_USERS } from './users';
import { database } from '../e2e-database';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** Store the site's banners, and how fast they turn. */
export const seedBanners = async (): Promise<void> => {
  // Pin the carousel rotation to the service-clamped minimum (3s — see
  // BannerNotificationService.getRotationInterval, which rejects values
  // below 3). The 6.5s default leaves only ~1.5s of margin inside the
  // auto-cycle test's 8s expect timeout on a loaded CI shard.
  await database.create('siteSettings', {
    key: 'carousel-rotation-interval',
    value: '3',
  });

  const now = new Date();
  const shown = {
    textColor: '#ffffff',
    displayFrom: now,
    displayUntil: new Date(now.getTime() + THIRTY_DAYS_MS),
    addedById: TEST_USERS.admin.id,
  };
  await database.createMany('bannerNotification', [
    // Slot 1 is the carousel's INITIAL (server-rendered) active strip, so it
    // carries the markup the sanitization chain must handle: an allowed
    // <strong> + <a>, plus a raw <script> and a javascript: link written
    // straight to the DB (bypassing the admin write action). The e2e test
    // asserts this strip WITHOUT navigating the carousel — placing it on
    // slot 1 means the read-boundary sanitizer's output is in the SSR HTML
    // and visible on load, independent of client hydration/rotation timing.
    {
      slotNumber: 1,
      content:
        'E2E Linked Banner <strong>bold</strong> ' +
        '<a href="https://example.com/promo">Promo link</a>' +
        '<script>window.__e2eBannerPwned = true</script>' +
        '<a href="javascript:window.__e2eBannerPwned2=true">evil</a>',
      backgroundColor: '#16213e',
      ...shown,
    },
    {
      slotNumber: 2,
      content: 'E2E Test Banner Two — Second test notification',
      backgroundColor: '#533483',
      ...shown,
    },
    {
      slotNumber: 3,
      content: 'E2E Test Banner Three — Third test notification',
      backgroundColor: '#e94560',
      ...shown,
    },
  ]);
};
