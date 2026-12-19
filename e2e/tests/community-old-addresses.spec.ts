/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { expect, test } from '../fixtures/base.fixture';

/**
 * The addresses community submissions had lead to the message board
 * (ADR-0035): links to them are in sent emails and shared posts. Read from
 * the response itself, which the proxy answers before any page.
 */

const AN_ID = '0123456789abcdef01234567';

const OLD_ADDRESSES = [
  '/community/submissions',
  '/community/submissions/submit',
  '/community/submissions/mine',
  `/community/submissions/${AN_ID}/edit`,
  `/community/${AN_ID}`,
  `/community/${AN_ID}/edit`,
  '/community/submit',
  '/community/mine',
  `/community?submission=${AN_ID}`,
  '/community?user=someone',
];

test('every address submissions had redirects for good to the message board', async ({ page }) => {
  for (const old of OLD_ADDRESSES) {
    const response = await page.request.get(old, { maxRedirects: 0 });
    // The page never navigates, so the location is read against any origin.
    const location = new URL(response.headers().location ?? '', 'http://origin.invalid');

    expect(`${old} ${response.status()} ${location.pathname}${location.search}`).toBe(
      `${old} 308 /community`
    );
  }
});

test('a path under the community that never was one is not found', async ({ page }) => {
  const response = await page.request.get('/community/nothing-here', { maxRedirects: 0 });

  expect(response.status()).toBe(404);
});

test('the message board itself is not redirected', async ({ page }) => {
  const response = await page.request.get('/community', { maxRedirects: 0 });

  expect(response.status()).toBe(200);
});
