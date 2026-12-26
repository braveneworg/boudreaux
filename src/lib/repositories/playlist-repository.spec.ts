/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { AddPlaylistItemData, CreatePlaylistData } from '@/lib/types/domain/playlist';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { PlaylistRepository } from './playlist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// The playlists; their items are in `playlist-repository-items.spec.ts`.

const OWNER_ID = 'a'.repeat(24);
const PLAYLIST_ID = 'c'.repeat(24);
const ITEM_ID = 'd'.repeat(24);
const AT = new Date('2026-01-01T00:00:00.000Z');

const createData: CreatePlaylistData = {
  ownerId: OWNER_ID,
  title: 'Mix',
  isPublic: false,
  coverImages: [],
};
const scalars = {
  ...createData,
  itemCount: 0,
  totalDuration: 0,
  createdAt: AT,
  updatedAt: AT,
};
const STORED = { _id: PLAYLIST_ID, ...scalars };
const PLAYLIST = { id: PLAYLIST_ID, ...scalars };

const trackItem: AddPlaylistItemData = {
  itemType: 'track',
  trackFileId: 'f'.repeat(24),
  releaseId: 'e'.repeat(24),
  videoId: null,
  title: 'Song One',
  artistName: 'Artist One',
  duration: 180,
};
const videoItem: AddPlaylistItemData = {
  itemType: 'video',
  trackFileId: null,
  releaseId: null,
  videoId: '1'.repeat(24),
  title: 'Clip Two',
  artistName: 'Artist Two',
  duration: 240,
};

const playlists = fakeModel();
const items = fakeModel();

describe('PlaylistRepository', () => {
  beforeEach(() => {
    useFakeModels({ playlist: playlists, playlistItem: items });
  });

  describe('create', () => {
    it('creates a playlist from the create data', async () => {
      playlists.create.mockResolvedValueOnce({ toObject: () => STORED });

      expect(await PlaylistRepository.create(createData)).toEqual(PLAYLIST);
      expect(playlists.create.mock.calls).toEqual([[createData]]);
    });
  });

  describe('createWithItems', () => {
    it('stores the playlist, its items in order and the counters in one transaction', async () => {
      const counting = fakeQuery({ matchedCount: 1 });
      playlists.create.mockResolvedValueOnce([{ toObject: () => STORED }]);
      playlists.updateOne.mockReturnValueOnce(counting);

      const result = await PlaylistRepository.createWithItems(createData, [trackItem, videoItem]);

      expect(result).toEqual(PLAYLIST);
      expect(playlists.create.mock.calls).toEqual([[[createData], { session: FAKE_SESSION }]]);
      expect(items.insertMany.mock.calls).toEqual([
        [
          [
            { ...trackItem, playlistId: PLAYLIST_ID, sortOrder: 0 },
            { ...videoItem, playlistId: PLAYLIST_ID, sortOrder: 1 },
          ],
          { session: FAKE_SESSION },
        ],
      ]);
      expect(playlists.updateOne.mock.calls).toEqual([
        [{ _id: PLAYLIST_ID }, { $set: { itemCount: 2, totalDuration: 420 } }],
      ]);
      expect(counting.chain).toEqual([['session', FAKE_SESSION], ['orFail']]);
    });

    it('stores no items for an empty batch', async () => {
      playlists.create.mockResolvedValueOnce([{ toObject: () => STORED }]);
      playlists.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await PlaylistRepository.createWithItems(createData, []);

      expect(items.insertMany).not.toHaveBeenCalled();
      expect(playlists.updateOne.mock.calls).toEqual([
        [{ _id: PLAYLIST_ID }, { $set: { itemCount: 0, totalDuration: 0 } }],
      ]);
    });
  });

  describe('findById', () => {
    it('finds a playlist by id', async () => {
      const reading = fakeQuery(STORED);
      playlists.findOne.mockReturnValueOnce(reading);

      expect(await PlaylistRepository.findById(PLAYLIST_ID)).toEqual(PLAYLIST);
      expect(playlists.findOne.mock.calls).toEqual([[{ _id: PLAYLIST_ID }]]);
      expect(reading.chain).toEqual([['lean']]);
    });

    it('returns null when the playlist is not found', async () => {
      playlists.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await PlaylistRepository.findById(ITEM_ID)).toBeNull();
    });
  });

  describe('findByIdWithItems', () => {
    it('includes items ordered by sortOrder asc', async () => {
      const reading = fakeQuery([{ _id: ITEM_ID, playlistId: PLAYLIST_ID, ...trackItem }]);
      playlists.findOne.mockReturnValueOnce(fakeQuery(STORED));
      items.find.mockReturnValueOnce(reading);

      const playlist = await PlaylistRepository.findByIdWithItems(PLAYLIST_ID);

      expect(playlist).toMatchObject({ ...PLAYLIST, items: [{ id: ITEM_ID, ...trackItem }] });
      expect(items.find.mock.calls).toEqual([[{ playlistId: PLAYLIST_ID }]]);
      expect(reading.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
    });

    it('returns null, reading no items, when the playlist is not found', async () => {
      playlists.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await PlaylistRepository.findByIdWithItems(ITEM_ID)).toBeNull();
      expect(items.find).not.toHaveBeenCalled();
    });
  });

  describe('findManyByOwner', () => {
    it('lists an owner page ordered by updatedAt desc with defaults', async () => {
      const reading = fakeQuery([STORED]);
      playlists.find.mockReturnValueOnce(reading);

      expect(await PlaylistRepository.findManyByOwner(OWNER_ID, {})).toEqual([PLAYLIST]);
      expect(playlists.find.mock.calls).toEqual([[{ ownerId: OWNER_ID }]]);
      expect(reading.chain).toEqual([
        ['sort', { updatedAt: -1 }],
        ['skip', 0],
        ['limit', 24],
        ['lean'],
      ]);
    });

    it('honors custom skip and take', async () => {
      const reading = fakeQuery([]);
      playlists.find.mockReturnValueOnce(reading);

      await PlaylistRepository.findManyByOwner(OWNER_ID, { skip: 24, take: 12 });

      expect(reading.chain).toEqual(
        expect.arrayContaining([
          ['skip', 24],
          ['limit', 12],
        ])
      );
    });

    it('answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await PlaylistRepository.findManyByOwner(OWNER_ID, { take: 0 })).toEqual([]);
      expect(playlists.find).not.toHaveBeenCalled();
    });

    it('adds a case-insensitive title filter when search is provided', async () => {
      playlists.find.mockReturnValueOnce(fakeQuery([]));

      await PlaylistRepository.findManyByOwner(OWNER_ID, { search: 'road' });

      expect(playlists.find.mock.calls).toEqual([
        [{ ownerId: OWNER_ID, title: containsText('road') }],
      ]);
    });
  });

  describe('update', () => {
    it('updates a playlist by id, writing only the fields given', async () => {
      const writing = fakeQuery({ ...STORED, title: 'Renamed' });
      playlists.findOneAndUpdate.mockReturnValueOnce(writing);

      const result = await PlaylistRepository.update(PLAYLIST_ID, {
        title: 'Renamed',
        isPublic: undefined,
      });

      expect(result).toEqual({ ...PLAYLIST, title: 'Renamed' });
      // `toStrictEqual` tells a field left out from one written as undefined.
      expect(playlists.findOneAndUpdate.mock.calls).toStrictEqual([
        [{ _id: PLAYLIST_ID }, { $set: { title: 'Renamed' } }, { returnDocument: 'after' }],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });

    it('rejects a playlist that is not stored as not found', async () => {
      playlists.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(PlaylistRepository.update(PLAYLIST_ID, {})).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('delete', () => {
    it('hard-deletes a playlist by id, and the items that name it', async () => {
      playlists.findOne.mockReturnValueOnce(fakeQuery(STORED));
      playlists.find.mockReturnValueOnce(fakeQuery([{ _id: PLAYLIST_ID }]));
      items.find.mockReturnValueOnce(fakeQuery([{ _id: ITEM_ID }]));
      items.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));
      playlists.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      expect(await PlaylistRepository.delete(PLAYLIST_ID)).toBeUndefined();
      expect(items.deleteMany.mock.calls).toEqual([[{ playlistId: { $in: [PLAYLIST_ID] } }]]);
      expect(playlists.deleteMany.mock.calls).toEqual([[{ _id: { $in: [PLAYLIST_ID] } }]]);
    });

    it('rejects a playlist that is not stored as not found', async () => {
      playlists.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(PlaylistRepository.delete(PLAYLIST_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
      expect(playlists.deleteMany).not.toHaveBeenCalled();
    });
  });
});
