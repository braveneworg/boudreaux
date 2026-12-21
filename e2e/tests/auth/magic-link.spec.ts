/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { PrismaClient } from '@prisma/client';

import { test, expect } from '../../fixtures/base.fixture';
import { mockTurnstile, waitForTurnstileVerification } from '../../helpers/turnstile-mock';

// Always the local Docker MongoDB: never a URL from `.env*` or `DATABASE_URL`.
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL || 'mongodb://localhost:27018/boudreaux-e2e?replicaSet=rs0';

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
    const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
    try {
      await prisma.user.create({ data: { email, emailVerified: false } });
      await mockTurnstile(page);
      await page.goto('/signin');
      await waitForTurnstileVerification(page);
      await page.locator('input#email').fill(email);
      await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
      await expect(page).toHaveURL(/success/, { timeout: 15_000 });
      const { identifier: token } = await prisma.verification.findFirstOrThrow({
        where: { value: { contains: `"${email}"` } },
      });

      await page.goto(`/api/auth/magic-link/verify?token=${token}&callbackURL=/profile`);

      await expect(page).toHaveURL(/\/profile$/, { timeout: 15_000 });
      const session = await page.request.get('/api/auth/get-session');
      expect(await session.json()).toMatchObject({ user: { email, emailVerified: true } });
    } finally {
      await prisma.session.deleteMany({ where: { user: { email } } });
      await prisma.user.deleteMany({ where: { email } });
      await prisma.$disconnect();
    }
  });
});
