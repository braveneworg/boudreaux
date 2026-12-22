/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { TRACK_SECONDS } from './formats';
import { PUBLIC_PLAYLIST_SNAPSHOT_TITLE, PUBLIC_PLAYLIST_TITLE } from './seeded-rows';
import { TEST_USERS } from './users';
import { database } from '../e2e-database';

import type { SeededTrackFile } from './formats';

/**
 * Store the public playlist of `playlists/playlist-public-search.spec.ts`:
 * the admin owns it, and its two items are seeded MP3 files. `itemCount` and
 * `totalDuration` are what the application keeps beside the items.
 */
export const seedPublicPlaylist = async ({
  alpha,
  beta,
}: {
  alpha: SeededTrackFile;
  beta: SeededTrackFile;
}): Promise<void> => {
  const items = [
    { file: alpha, title: PUBLIC_PLAYLIST_SNAPSHOT_TITLE },
    { file: beta, title: 'E2E Track Beta' },
  ];
  const playlist = await database.create('playlist', {
    ownerId: TEST_USERS.admin.id,
    title: PUBLIC_PLAYLIST_TITLE,
    isPublic: true,
    coverImages: [],
    itemCount: items.length,
    totalDuration: items.length * TRACK_SECONDS,
  });
  await database.createMany(
    'playlistItem',
    items.map(({ file, title }, sortOrder) => ({
      playlistId: playlist.id,
      itemType: 'track',
      trackFileId: file.id,
      releaseId: file.releaseId,
      title,
      artistName: 'E2E Artist',
      duration: TRACK_SECONDS,
      sortOrder,
    }))
  );
};
