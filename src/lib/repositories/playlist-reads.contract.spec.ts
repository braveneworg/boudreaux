/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PlaylistRepository } from './playlist-repository';

// Contract: what each playlist read answers on a real MongoDB. The writes are
// in `playlist-writes.contract.spec.ts`, and those that fail part-way or race
// in `playlist-rollback.contract.spec.ts`. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const OWNER_ID = 'a1'.repeat(12);
const LISTENER_ID = 'b2'.repeat(12);
const AT = new Date('2026-01-01T00:00:00.000Z');
const onDay = (day: number): Date => new Date(Date.UTC(2026, 1, day));

const ids = { road: '', sleep: '', roadHome: '', secret: '' };
const items = { first: '', second: '', clip: '', secret: '', named: '' };
const TRACK_ID = 'c3'.repeat(12);
const VIDEO_ID = 'd4'.repeat(12);

const idsOf = (rows: Array<{ id: string }>): string[] => rows.map(({ id }) => id);

beforeAll(async () => {
  const mine = { ownerId: OWNER_ID, isPublic: true, createdAt: AT };
  ids.road = await seed('playlist', {
    ...mine,
    title: `${prefix}Road Trip`,
    coverImages: ['one.jpg', 'two.jpg'],
    itemCount: 3,
    totalDuration: 540,
    updatedAt: onDay(1),
  });
  ids.sleep = await seed('playlist', { ...mine, coverImages: undefined, updatedAt: onDay(3) });
  ids.roadHome = await seed('playlist', {
    ...mine,
    title: `${prefix}ROAD home (2)`,
    updatedAt: onDay(2),
  });
  ids.secret = await seed('playlist', { ownerId: OWNER_ID, isPublic: false, updatedAt: onDay(4) });

  const stamps = { addedAt: AT, createdAt: AT, updatedAt: AT };
  const inRoad = { playlistId: ids.road, artistName: 'An Artist', ...stamps };
  items.second = await seed('playlistItem', { ...inRoad, sortOrder: 1, title: `${prefix}SONG b` });
  items.first = await seed('playlistItem', {
    ...inRoad,
    sortOrder: 0,
    title: `${prefix}song (a)`,
    trackFileId: TRACK_ID,
    videoId: null,
    duration: 180,
  });
  items.clip = await seed('playlistItem', {
    ...inRoad,
    sortOrder: 2,
    itemType: 'video',
    title: `${prefix}song video`,
    trackFileId: undefined,
    releaseId: undefined,
    videoId: VIDEO_ID,
  });
  items.secret = await seed('playlistItem', {
    playlistId: ids.secret,
    title: `${prefix}song secret`,
  });
  items.named = await seed('playlistItem', {
    playlistId: ids.sleep,
    title: `${prefix}other`,
    artistName: 'song',
  });
});

afterAll(removeSeeded);

describe('PlaylistRepository reads (Docker Mongo contract)', () => {
  const ROAD = {
    ownerId: OWNER_ID,
    title: `${prefix}Road Trip`,
    isPublic: true,
    coverImages: ['one.jpg', 'two.jpg'],
    itemCount: 3,
    totalDuration: 540,
    createdAt: AT,
    updatedAt: onDay(1),
  };

  it('answers a playlist by id, and null for none', async () => {
    expect(await PlaylistRepository.findById(ids.road)).toEqual({ id: ids.road, ...ROAD });
    expect(await PlaylistRepository.findById(ABSENT)).toBeNull();
  });

  it('answers an absent list of covers as an empty one', async () => {
    expect((await PlaylistRepository.findById(ids.sleep))?.coverImages).toEqual([]);
  });

  it('answers a playlist with its items in order', async () => {
    const playlist = await PlaylistRepository.findByIdWithItems(ids.road);

    expect(playlist).toMatchObject({ id: ids.road, ...ROAD });
    expect(idsOf(playlist?.items ?? [])).toEqual([items.first, items.second, items.clip]);
    expect(playlist?.items[2]).toEqual({
      id: items.clip,
      playlistId: ids.road,
      itemType: 'video',
      trackFileId: null,
      releaseId: null,
      videoId: VIDEO_ID,
      title: `${prefix}song video`,
      artistName: 'An Artist',
      duration: 0,
      sortOrder: 2,
      addedAt: AT,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it('answers no items for an empty playlist, and null for none', async () => {
    expect((await PlaylistRepository.findByIdWithItems(ids.roadHome))?.items).toEqual([]);
    expect(await PlaylistRepository.findByIdWithItems(ABSENT)).toBeNull();
  });

  it('lists an owner’s playlists, the one touched last first, a page at a time', async () => {
    const all = await PlaylistRepository.findManyByOwner(OWNER_ID, {});
    const page = await PlaylistRepository.findManyByOwner(OWNER_ID, { skip: 1, take: 2 });

    expect(idsOf(all)).toEqual([ids.secret, ids.sleep, ids.roadHome, ids.road]);
    expect(idsOf(page)).toEqual([ids.sleep, ids.roadHome]);
    expect(all[3]).toEqual({ id: ids.road, ...ROAD });
  });

  it('answers none for a page of none, and none to another owner', async () => {
    expect([
      await PlaylistRepository.findManyByOwner(OWNER_ID, { take: 0 }),
      await PlaylistRepository.findManyByOwner(LISTENER_ID, {}),
    ]).toEqual([[], []]);
  });

  it('narrows an owner’s playlists by title, whatever the case, as text', async () => {
    const search = (term: string): Promise<Array<{ id: string }>> =>
      PlaylistRepository.findManyByOwner(OWNER_ID, { search: `${prefix}${term}` });

    expect(idsOf(await search('road'))).toEqual([ids.roadHome, ids.road]);
    expect(idsOf(await search('road home (2)'))).toEqual([ids.roadHome]);
  });

  it('finds an item of the same track, or of the same video, in the one playlist', async () => {
    const find = PlaylistRepository.findDuplicateItem;

    expect((await find(ids.road, { trackFileId: TRACK_ID }))?.id).toBe(items.first);
    expect((await find(ids.road, { videoId: VIDEO_ID }))?.id).toBe(items.clip);
    expect([
      await find(ids.sleep, { trackFileId: TRACK_ID }),
      await find(ids.road, { videoId: TRACK_ID }),
      await find(ids.road, {}),
    ]).toEqual([null, null, null]);
  });

  it('finds the tracks of others’ public playlists by title, each with its playlist', async () => {
    const found = await PlaylistRepository.searchPublicTrackItems(`${prefix}song`, LISTENER_ID, 10);

    expect(new Set(idsOf(found))).toEqual(new Set([items.first, items.second]));
    expect(found.find(({ id }) => id === items.first)).toEqual({
      id: items.first,
      playlistId: ids.road,
      itemType: 'track',
      trackFileId: TRACK_ID,
      releaseId: expect.any(String),
      videoId: null,
      title: `${prefix}song (a)`,
      artistName: 'An Artist',
      duration: 180,
      sortOrder: 0,
      addedAt: AT,
      createdAt: AT,
      updatedAt: AT,
      playlist: { id: ids.road, title: `${prefix}Road Trip` },
    });
  });

  it('leaves the caller’s own tracks out, and answers no more than asked', async () => {
    const search = `${prefix}song`;

    expect(await PlaylistRepository.searchPublicTrackItems(search, OWNER_ID, 10)).toEqual([]);
    expect(await PlaylistRepository.searchPublicTrackItems(search, LISTENER_ID, 1)).toHaveLength(1);
    expect(await PlaylistRepository.searchPublicTrackItems(search, LISTENER_ID, 0)).toEqual([]);
  });
});
