/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { MAX_PLAYLIST_ITEMS } from '@/lib/constants/playlists';
import { DataError } from '@/lib/types/domain/errors';
import {
  deleteRows,
  findRows,
  insertRow,
  insertRows,
  readRow,
} from '@/test-utils/contract-db/contract-database';

import { PlaylistService } from './playlist-service';

// Contract: on a real MongoDB, through `PlaylistService.addItem` and the real
// repository transaction, a playlist never holds more than
// `MAX_PLAYLIST_ITEMS`. Adds that land together on a playlist one under its
// cap may each have read the old count; at most one of them may be stored.
//
// Reach: one browser tab cannot run two adds at once, because Next.js
// dispatches Server Actions one at a time per client. Two tabs or two devices
// signed in as the same listener can. This is the two-tab case, without the
// action gate in front of it. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;

/** Playlists raced, each from one under its cap. */
const PLAYLISTS = 6;
/** Adds fired at each playlist. */
const CONCURRENT_ADDS = 12;
/**
 * Gap between the adds' starts. Adds that start together overlap in their
 * transactions and MongoDB aborts all but one with a write conflict; the cap
 * is lost to an add that loads the playlist before another commits and opens
 * its transaction after. A few milliseconds apart gives both shapes.
 */
const STAGGER_MS = 3;

interface RaceOutcome {
  stored: number;
  itemCount: number;
  sortOrders: number[];
  results: string[];
}

let userId = '';
let videoId = '';
const playlistIds: string[] = [];
const outcomes: RaceOutcome[] = [];

/** `stored`, or the code a refused add carried. */
const describeResult = (result: PromiseSettledResult<unknown>): string => {
  if (result.status === 'fulfilled') return 'stored';
  return result.reason instanceof DataError ? result.reason.code : 'non-data-error';
};

// Every row is seeded, and every write is run, here: the tests run shuffled
// and only read.
beforeAll(async () => {
  userId = await insertRow('user', { email: `${prefix}owner@example.com` });
  videoId = await insertRow('video', {
    title: `${prefix}video`,
    artist: `${prefix}artist`,
    category: 'MUSIC',
    s3Key: `media/videos/${prefix}video.mp4`,
    fileName: 'video.mp4',
    mimeType: 'video/mp4',
    durationSeconds: 60,
    releasedOn: new Date('2026-01-01T00:00:00.000Z'),
    publishedAt: new Date('2026-01-01T00:00:00.000Z'),
  });

  // Each one under the cap.
  for (let index = 0; index < PLAYLISTS; index++) {
    const id = await insertRow('playlist', {
      ownerId: userId,
      title: `${prefix}playlist-${index}`,
      itemCount: MAX_PLAYLIST_ITEMS - 1,
      totalDuration: (MAX_PLAYLIST_ITEMS - 1) * 60,
    });
    await insertRows(
      'playlistItem',
      Array.from({ length: MAX_PLAYLIST_ITEMS - 1 }, (_, sortOrder) => ({
        playlistId: id,
        itemType: 'video',
        videoId,
        title: `${prefix}item`,
        artistName: `${prefix}artist`,
        duration: 60,
        sortOrder,
      }))
    );
    playlistIds.push(id);
  }

  for (const playlistId of playlistIds) {
    const results = await Promise.allSettled(
      Array.from({ length: CONCURRENT_ADDS }, async (_, index) => {
        await new Promise((resolve) => setTimeout(resolve, index * STAGGER_MS));
        return PlaylistService.addItem(userId, {
          playlistId,
          ref: { itemType: 'video', videoId },
          force: true,
        });
      })
    );
    const playlist = await readRow('playlist', playlistId, ['itemCount']);
    const items = await findRows('playlistItem', { playlistId }, ['sortOrder'], 'sortOrder');
    outcomes.push({
      stored: items.length,
      itemCount: playlist.itemCount,
      sortOrders: items.map(({ sortOrder }) => sortOrder),
      results: results.map(describeResult),
    });
  }
}, 120_000);

afterAll(async () => {
  if (playlistIds.length > 0) {
    await deleteRows('playlistItem', { playlistId: playlistIds });
    await deleteRows('playlist', { id: playlistIds });
  }
  if (videoId) await deleteRows('video', { id: videoId });
  if (userId) await deleteRows('user', { id: userId });
});

describe('playlist item cap under concurrent adds (Docker Mongo contract)', () => {
  it('never stores more items than the cap', () => {
    expect(outcomes.map(({ stored }) => stored)).toEqual(
      Array.from({ length: PLAYLISTS }, () => MAX_PLAYLIST_ITEMS)
    );
  });

  it('keeps the denormalized itemCount equal to the stored items', () => {
    expect(outcomes.map(({ itemCount, stored }) => itemCount - stored)).toEqual(
      Array.from({ length: PLAYLISTS }, () => 0)
    );
  });

  it('keeps sortOrder dense, with no position taken twice', () => {
    expect(outcomes.map(({ sortOrders }) => sortOrders)).toEqual(
      Array.from({ length: PLAYLISTS }, () =>
        Array.from({ length: MAX_PLAYLIST_ITEMS }, (_, index) => index)
      )
    );
  });

  it('stores exactly one of the racing adds per playlist', () => {
    expect(
      outcomes.map(({ results }) => results.filter((result) => result === 'stored').length)
    ).toEqual(Array.from({ length: PLAYLISTS }, () => 1));
  });
});
