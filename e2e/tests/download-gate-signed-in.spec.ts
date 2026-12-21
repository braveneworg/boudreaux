/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { expect, test } from '../fixtures/base.fixture';
import { database } from '../helpers/e2e-database';
import { openReleaseDeepLink } from '../helpers/release-deep-link';
import { createStampedUser, newStampedUserContext } from '../helpers/stamped-user';

import type { APIRequestContext, Browser, BrowserContext } from '@playwright/test';

/**
 * A signed-in user's bundle downloads go through the download gate (#807,
 * ADR-0018): free formats are granted on any release, premium formats only on
 * a purchased one, and only free draws count toward the free cap.
 *
 * The checks read the gate's preflight answer (`respond=preflight`), which
 * decides without touching S3 or charging anything. Each test signs in its
 * own stamped user, because a free bundle's stream records real draws in CI,
 * where the server has S3 credentials, and the shared users' caps are read by
 * other specs.
 */

const STAMP = randomUUID().slice(0, 8);

/** Free formats per seeded release: only MP3 on Album Two; FLAC on Album One. */
const FREE_FORMAT = 'MP3_320KBPS';
const PREMIUM_FORMAT = 'FLAC';
const FREE_DOWNLOAD_CAP = 3;

const userIds: string[] = [];
let albumOneId: string;
let albumTwoId: string;

const preflightUrl = (releaseId: string, format: string): string =>
  `/api/releases/${releaseId}/download/bundle?formats=${format}&respond=preflight`;

const signInNewUser = async (
  browser: Browser,
  label: string
): Promise<{ userId: string; context: BrowserContext; request: APIRequestContext }> => {
  const user = await createStampedUser({
    handle: `e2egate${label}${STAMP}`,
    name: `E2E Gate ${label} ${STAMP}`,
  });
  userIds.push(user.id);
  const context = await newStampedUserContext(browser, user);
  return { userId: user.id, context, request: context.request };
};

const recordDraws = (userId: string, releaseId: string, mode: 'free' | 'purchased') =>
  database.createMany(
    'downloadEvent',
    Array.from({ length: FREE_DOWNLOAD_CAP }, () => ({
      userId,
      releaseId,
      formatType: FREE_FORMAT,
      success: true,
      mode,
    }))
  );

test.beforeAll(async () => {
  const releases = await database.find('release', {
    title: { $in: ['E2E Album One', 'E2E Album Two'] },
  });
  albumOneId = releases.find(({ title }) => title === 'E2E Album One')?.id ?? '';
  albumTwoId = releases.find(({ title }) => title === 'E2E Album Two')?.id ?? '';
  expect(albumOneId).not.toBe('');
  expect(albumTwoId).not.toBe('');
});

test.afterAll(async () => {
  // Deleting a user keeps their download events, without their id.
  await database.purge('downloadEvent', { userId: { $in: userIds } });
  await database.purge('user', { _id: { $in: userIds } });
});

test.describe('Download gate for signed-in users', () => {
  test('the free bundle in the dialog passes the gate', async ({ browser }) => {
    const { context } = await signInNewUser(browser, 'dialog');
    try {
      const page = await context.newPage();
      await openReleaseDeepLink(page, albumTwoId);
      await page.getByRole('button', { name: 'Download' }).click();
      await expect(page.getByRole('heading', { name: 'Download', exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await page.getByLabel(/FREE digital formats.*320Kbps.*AAC/i).click();

      await page.getByRole('button', { name: 'Download', exact: true }).click();

      // The free step asks for formats before anything is requested.
      await expect(page.getByRole('heading', { name: 'Free Download' })).toBeVisible();
      await page.getByRole('combobox').click();
      await page.getByRole('option', { name: /MP3 320kbps/i }).click();
      await page.keyboard.press('Escape');
      const preflight = page.waitForResponse(
        (response) =>
          response.url().includes(`/api/releases/${albumTwoId}/download/bundle`) &&
          response.url().includes('respond=preflight')
      );
      await page.getByRole('button', { name: /^Download 1 format/ }).click();
      expect((await preflight).status()).toBe(200);
    } finally {
      await context.close();
    }
  });

  test('premium formats need a purchase, and a purchase grants them', async ({ browser }) => {
    const { userId, context, request } = await signInNewUser(browser, 'premium');
    try {
      const refused = await request.get(preflightUrl(albumOneId, PREMIUM_FORMAT));
      expect(refused.status()).toBe(403);
      expect(((await refused.json()) as { error?: string }).error).toBe('PURCHASE_REQUIRED');

      await database.create('releasePurchase', {
        userId,
        releaseId: albumOneId,
        amountPaid: 500,
        stripePaymentIntentId: `pi_e2e_gate_${STAMP}`,
      });
      const granted = await request.get(preflightUrl(albumOneId, PREMIUM_FORMAT));
      expect(granted.status()).toBe(200);
    } finally {
      await context.close();
    }
  });

  test('only free draws count toward the free cap', async ({ browser }) => {
    const { userId, context, request } = await signInNewUser(browser, 'cap');
    try {
      await recordDraws(userId, albumTwoId, 'purchased');
      expect((await request.get(preflightUrl(albumTwoId, FREE_FORMAT))).status()).toBe(200);

      await recordDraws(userId, albumTwoId, 'free');
      const capped = await request.get(preflightUrl(albumTwoId, FREE_FORMAT));
      expect(capped.status()).toBe(403);
      expect(((await capped.json()) as { error?: string }).error).toBe('CAP_REACHED');
    } finally {
      await context.close();
    }
  });
});
