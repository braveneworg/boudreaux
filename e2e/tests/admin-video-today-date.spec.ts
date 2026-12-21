/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { E2E_TODAY_RELEASE_MARKER } from '@/lib/services/fake-release-day';

import { expect, test } from '../fixtures/auth.fixture';
import { database } from '../helpers/e2e-database';
import { deleteVideoCascade } from '../helpers/e2e-db';

/**
 * Today is never a release date by itself (#743, #810). The marker in the
 * title makes both fakes answer today: the release-date lookup and the
 * enrichment run. The lookup treats today as a miss, and the run leaves its
 * today-dated suggestion pending instead of filling the empty date.
 */

const STAMP = randomUUID().slice(0, 8);
const ARTIST_NAME = `ZZ E2E Today Artist ${STAMP}`;
let videoId: string | undefined;
let artistId: string | undefined;

test.afterAll(async () => {
  if (videoId) await deleteVideoCascade(videoId);
  if (artistId) await database.purge('artist', { _id: artistId });
});

test('a today-dated release suggestion stays pending on a dateless draft', async ({
  adminPage,
}) => {
  // A fake lookup, a fake run of at least 4s, polling and a reload.
  test.slow();
  ({ id: videoId } = await database.create('video', {
    title: `E2E Today ${STAMP} ${E2E_TODAY_RELEASE_MARKER}`,
    artist: ARTIST_NAME,
    category: 'MUSIC',
    s3Key: `media/videos/e2e/e2e-today-${STAMP}.mp4`,
    fileName: 'e2e-today.mp4',
    mimeType: 'video/mp4',
    fileSize: BigInt(1048576),
    archivedAt: new Date('2000-01-01T00:00:00.000Z'),
  }));
  // Enrichment reads the video's linked artists, as on a saved video: saving
  // the form links one artist per name in the artist field.
  ({ id: artistId } = await database.create('artist', {
    firstName: 'ZZ',
    surname: `E2E Today ${STAMP}`,
    slug: `zz-e2e-today-artist-${STAMP}`,
    displayName: ARTIST_NAME,
  }));
  await database.create('videoArtist', { videoId, artistId, role: 'PRIMARY', sortOrder: 0 });

  await adminPage.goto(`/admin/videos/${videoId}`);
  const dateInput = adminPage.getByPlaceholder('mm/dd/yyyy').first();
  // The lookup ran and treated today as a miss: it keeps retrying (20s, then
  // 60s) and never fills the field.
  await expect(
    adminPage.getByRole('status').filter({ hasText: 'Looking up release date' })
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(dateInput).toHaveValue('');

  const panel = adminPage.getByTestId('video-enrichment-panel');
  await panel.getByRole('button', { name: 'Run enrichment' }).click();
  await expect(panel.getByTestId('video-enrichment-status-chip')).toHaveText('Enriched', {
    timeout: 45_000,
  });

  const card = adminPage.getByTestId('video-release-date-suggestion');
  await expect(card.getByRole('button', { name: 'Apply Release date suggestion' })).toBeEnabled();
  await expect(card.getByText('Applied', { exact: true })).toHaveCount(0);
  await expect(dateInput).toHaveValue('');

  const stored = await database.get('video', { _id: videoId });
  expect(stored.releasedOn).toBeNull();
  const suggestion = await database.findOne('videoEnrichmentSuggestion', {
    videoId,
    field: 'releasedOn',
  });
  expect(suggestion?.status).toBe('pending');
});
