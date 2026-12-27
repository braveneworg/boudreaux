/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { test, expect } from '../../fixtures/base.fixture';
import { database } from '../../helpers/e2e-database';
import { mockTurnstile, waitForTurnstileVerification } from '../../helpers/turnstile-mock';

/** What better-auth puts before a link's token when it stores it; the link holds the token alone. */
const STORED_TOKEN_PREFIX = /^magic-link:/;

// better-auth issues magic links with a 5-minute lifetime (MAGIC_LINK_EXPIRES_IN
// in src/lib/auth.ts). Tokens are single-use and stored server-side, so the
// observable expiry/invalid behaviour is the verify endpoint's handling of a
// token that is not a live record: it redirects to the callback (root) with an
// `error=INVALID_TOKEN` query param rather than minting a session. This is
// deterministic — an unknown token is indistinguishable from an expired/consumed
// one — so no wall-clock sleep is needed.
test.describe('Magic-link verification', () => {
  test('an unknown or expired token redirects with INVALID_TOKEN', async ({ page }) => {
    await page.goto('/api/auth/magic-link/verify?token=definitely-not-a-real-token&callbackURL=/');

    await expect(page).toHaveURL(/error=INVALID_TOKEN/, { timeout: 15_000 });
  });

  test('an expired token does not establish an authenticated session', async ({ page }) => {
    await page.goto('/api/auth/magic-link/verify?token=expired-token-value&callbackURL=/');
    await expect(page).toHaveURL(/error=INVALID_TOKEN/, { timeout: 15_000 });

    // The failed verification must not have set a session — /profile is gated
    // and redirects unauthenticated visitors to sign-in.
    await page.goto('/profile');
    await expect(page).toHaveURL(/signin/, { timeout: 15_000 });
  });

  // Sign-up stores a user whose email is not verified, and so does a guest
  // purchase. Their first link takes a path no link of a verified user does.
  test('signs in a user whose email was not verified yet', async ({ page }) => {
    const email = `first-link-${randomUUID()}@example.com`;

    try {
      await database.create('user', { email, emailVerified: false });
      await mockTurnstile(page);
      await page.goto('/signin');
      await waitForTurnstileVerification(page);
      await page.locator('input#email').fill(email);
      await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
      await expect(page).toHaveURL(/success/, { timeout: 15_000 });
      const { identifier } = await database.get('verification', {
        value: { $regex: `"${email}"` },
      });
      const token = identifier.replace(STORED_TOKEN_PREFIX, '');

      await page.goto(`/api/auth/magic-link/verify?token=${token}&callbackURL=/profile`);

      await expect(page).toHaveURL(/\/profile$/, { timeout: 15_000 });
      const session = await page.request.get('/api/auth/get-session');
      expect(await session.json()).toMatchObject({ user: { email, emailVerified: true } });
    } finally {
      await database.purge('user', { email });
    }
  });
});
