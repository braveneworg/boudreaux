/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { Long } from 'mongodb';

import type { AddPlaylistItemData } from '@/lib/types/domain/playlist';
import {
  deleteRows,
  findRowIds,
  findRows,
  readDocuments,
  readRow,
} from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { PlaylistRepository } from './playlist-repository';

// Contract: what each playlist write stores on a real MongoDB, and what it
// refuses. A write that fails part-way and the ones that race are in
// `playlist-rollback.contract.spec.ts`. Each case stores playlists of its
// own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '0'.repeat(24);
const OWNER_ID = 'e5'.repeat(12);
const TRACK_ID = 'c3'.repeat(12);
const VIDEO_ID = 'd4'.repeat(12);
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');
const CAP = { maxItems: 3 };

const TRACK: AddPlaylistItemData = {
  itemType: 'track',
  trackFileId: TRACK_ID,
  releaseId: 'f6'.repeat(12),
  videoId: null,
  title: 'Song One',
  artistName: prefix,
  duration: 180,
};
const CLIP: AddPlaylistItemData = {
  itemType: 'video',
  trackFileId: null,
  releaseId: null,
  videoId: VIDEO_ID,
  title: 'Clip Two',
  artistName: prefix,
  duration: 240,
};

const newPlaylist = (name: string) => ({
  ownerId: OWNER_ID,
  title: `${prefix}made:${name}`,
  isPublic: true,
  coverImages: ['cover.jpg'],
});

/** A playlist of a case's own, last touched long ago, with this many 60-second items. */
const playlistOf = async (length: number): Promise<{ id: string; itemIds: string[] }> => {
  const stamps = { createdAt: LONG_AGO, updatedAt: LONG_AGO };
  const id = await seed('playlist', { itemCount: length, totalDuration: length * 60, ...stamps });
  const itemIds: string[] = [];
  for (let sortOrder = 0; sortOrder < length; sortOrder++) {
    itemIds.push(
      await seed('playlistItem', { playlistId: id, sortOrder, duration: 60, ...stamps })
    );
  }
  return { id, itemIds };
};

const notFound = { name: 'DataError', code: 'NOT_FOUND' };

afterAll(async () => {
  await deleteRows('playlistItem', { artistName: prefix });
  await deleteRows('playlist', { title: { startsWith: `${prefix}made:` } });
  await removeSeeded();
});

describe('PlaylistRepository writes (Docker Mongo contract)', () => {
  it('stores an empty playlist and answers what the next read does', async () => {
    const created = await PlaylistRepository.create(newPlaylist('empty'));

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      ...newPlaylist('empty'),
      itemCount: 0,
      totalDuration: 0,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(await PlaylistRepository.findById(created.id)).toEqual(created);
  });

  it('refuses a title the owner already uses as a duplicate', async () => {
    await PlaylistRepository.create(newPlaylist('taken'));

    await expect(PlaylistRepository.create(newPlaylist('taken'))).rejects.toMatchObject({
      name: 'DataError',
      code: 'DUPLICATE',
    });
    await expect(
      PlaylistRepository.createWithItems(newPlaylist('taken'), [TRACK])
    ).rejects.toMatchObject({ name: 'DataError', code: 'DUPLICATE' });
  });

  it('stores a playlist with its items in the order given, and the counters', async () => {
    const { id, itemCount } = await PlaylistRepository.createWithItems(newPlaylist('full'), [
      TRACK,
      CLIP,
    ]);
    const stored = await PlaylistRepository.findByIdWithItems(id);

    // The answer is the playlist as it was created, before its items.
    expect(itemCount).toBe(0);
    expect(stored).toMatchObject({ itemCount: 2, totalDuration: 420 });
    expect(stored?.items).toMatchObject([
      { ...TRACK, playlistId: id, sortOrder: 0 },
      { ...CLIP, playlistId: id, sortOrder: 1 },
    ]);
  });

  it('stores a playlist given no items with its counters at zero', async () => {
    const { id } = await PlaylistRepository.createWithItems(newPlaylist('none'), []);

    expect(await readRow('playlist', id, ['itemCount', 'totalDuration'])).toEqual({
      itemCount: 0,
      totalDuration: 0,
    });
  });

  it('updates the fields given, leaves the rest and moves the update stamp', async () => {
    const { id } = await playlistOf(1);
    const { title } = await readRow('playlist', id, ['title']);

    const updated = await PlaylistRepository.update(id, { isPublic: true, title: undefined });

    expect(updated).toMatchObject({ id, title, isPublic: true, itemCount: 1 });
    expect([updated.createdAt, updated.updatedAt > LONG_AGO]).toEqual([LONG_AGO, true]);
    expect(await PlaylistRepository.findById(id)).toEqual(updated);
  });

  it('deletes a playlist and its items', async () => {
    const { id } = await playlistOf(2);

    expect(await PlaylistRepository.delete(id)).toBeUndefined();

    expect([
      await PlaylistRepository.findById(id),
      await findRowIds('playlistItem', { playlistId: id }),
    ]).toEqual([null, []]);
  });

  it('adds an item last, answers it, and counts it', async () => {
    const { id } = await playlistOf(2);

    const added = await PlaylistRepository.addItem(id, TRACK, CAP);

    const playlist = await PlaylistRepository.findByIdWithItems(id);
    expect(added).toEqual({ status: 'added', item: playlist?.items[2] });
    expect(playlist).toMatchObject({ itemCount: 3, totalDuration: 300, createdAt: LONG_AGO });
    expect(playlist?.items[2]).toMatchObject({ ...TRACK, playlistId: id, sortOrder: 2 });
    expect((playlist?.updatedAt ?? LONG_AGO) > LONG_AGO).toBe(true);
  });

  it('adds nothing to a playlist at its cap', async () => {
    const { id, itemIds } = await playlistOf(3);

    expect(await PlaylistRepository.addItem(id, TRACK, CAP)).toEqual({ status: 'full' });
    expect(await findRowIds('playlistItem', { playlistId: id })).toEqual(itemIds);
  });

  it('takes a removed item off the counters', async () => {
    const { id, itemIds } = await playlistOf(3);

    await PlaylistRepository.removeItem(id, itemIds[1] ?? '');

    expect(await readRow('playlist', id, ['itemCount', 'totalDuration'])).toEqual({
      itemCount: 2,
      totalDuration: 120,
    });
  });

  it('puts the items in the order given', async () => {
    const { id, itemIds } = await playlistOf(3);
    const reversed = [...itemIds].reverse();

    await PlaylistRepository.reorderItems(id, reversed);

    const stored = await findRows('playlistItem', { playlistId: id }, ['id'], 'sortOrder');
    expect(stored.map((item) => item.id)).toEqual(reversed);
  });

  it('stores each new position as the schema stores one', async () => {
    const { id, itemIds } = await playlistOf(3);

    await PlaylistRepository.reorderItems(id, [...itemIds].reverse());

    const stored = await readDocuments('playlistItem', { playlistId: id });
    expect(stored.map(({ sortOrder }) => sortOrder)).toEqual(
      [2, 1, 0].map((position) => Long.fromNumber(position))
    );
  });

  it('leaves the order as it was when one id is another playlist’s item', async () => {
    const { id, itemIds } = await playlistOf(2);
    const { itemIds: others } = await playlistOf(1);

    await expect(
      PlaylistRepository.reorderItems(id, [...[...itemIds].reverse(), ...others])
    ).rejects.toMatchObject(notFound);

    const stored = await findRows('playlistItem', { playlistId: id }, ['id'], 'sortOrder');
    expect(stored.map((item) => item.id)).toEqual(itemIds);
  });

  it('accepts the empty order of a playlist with no items', async () => {
    const { id } = await playlistOf(0);

    await expect(PlaylistRepository.reorderItems(id, [])).resolves.toBeUndefined();
  });

  it('keeps an item another playlist holds when asked to remove it', async () => {
    const { id } = await playlistOf(1);
    const { itemIds } = await playlistOf(1);

    await expect(PlaylistRepository.removeItem(id, itemIds[0] ?? '')).rejects.toMatchObject(
      notFound
    );
    expect(await findRowIds('playlistItem', { id: itemIds[0] })).toEqual(itemIds);
  });

  it.each([
    ['update', () => PlaylistRepository.update(ABSENT, { title: `${prefix}x` })],
    ['delete', () => PlaylistRepository.delete(ABSENT)],
    ['addItem', () => PlaylistRepository.addItem(ABSENT, TRACK, CAP)],
    ['removeItem', () => PlaylistRepository.removeItem(ABSENT, ABSENT)],
  ])('rejects %s of a playlist that is not stored as not found', async (_, write) => {
    await expect(write()).rejects.toMatchObject(notFound);
  });
});
