/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { E2E_PRODUCER_ONE_ID, POSTER_CANDIDATES_VIDEO_ID, SCHEDULED_VIDEO_ID } from './seeded-rows';
import { defaultVideoRows, GOLF_TITLE, videoRow } from '../../../scripts/seed/video-rows';
import { database } from '../e2e-database';

/**
 * Store the listed videos, which the development seed stores too, and the
 * scheduled one. The specs assert on their titles, order and counts.
 */
export const seedVideos = async (): Promise<void> => {
  await database.createMany(
    'video',
    // Golf's id is pinned, so the poster-select spec opens its edit page directly.
    defaultVideoRows().map((row) =>
      row.title === GOLF_TITLE ? { ...row, _id: POSTER_CANDIDATES_VIDEO_ID } : row
    )
  );

  // `publishedAt` lies far ahead, so the video stays scheduled in any run: it
  // has the Scheduled badge in /admin/videos, the public listing leaves it
  // out, and the dashboard counts it as a draft. `releasedOn` falls within
  // the others' range, so the assertions on their order still hold.
  await database.create('video', {
    ...videoRow({
      title: 'E2E Video Scheduled',
      artist: 'E2E Artist Two',
      category: 'MUSIC',
      releasedOn: new Date('2026-01-06T00:00:00.000Z'),
      durationSeconds: 150,
      publishedAt: new Date('2099-01-01T00:00:00.000Z'),
    }),
    _id: SCHEDULED_VIDEO_ID,
  });

  // One producer, for the producers combobox to find. It moves no video count.
  await database.create('producer', { _id: E2E_PRODUCER_ONE_ID, name: 'E2E Producer One' });
};
