/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { dataConnection } from '@/lib/mongoose';
import type { AddPlaylistItemData } from '@/lib/types/domain/playlist';
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
  type FakeQuery,
} from '@/test-utils/fake-data-model';

import { PlaylistRepository } from './playlist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const PLAYLIST_ID = 'c'.repeat(24);
const ITEM_ID = 'd'.repeat(24);
const CONFLICT = Object.assign(new Error('write conflict'), { code: 112 });
const CAP = { maxItems: 200 };

const trackItem: AddPlaylistItemData = {
  itemType: 'track',
  trackFileId: 'f'.repeat(24),
  releaseId: 'e'.repeat(24),
  videoId: null,
  title: 'Song One',
  artistName: 'Artist One',
  duration: 180,
};
const STORED = { _id: ITEM_ID, playlistId: PLAYLIST_ID, ...trackItem, sortOrder: 3 };

const playlists = fakeModel();
const items = fakeModel();

/** Have a transaction whose work loses a write conflict run it once more, as the driver does. */
const runAgainOnConflict = (): void => {
  Reflect.set(
    dataConnection(),
    'transaction',
    async (work: (session: unknown) => Promise<unknown>) => {
      await expect(work(FAKE_SESSION)).rejects.toBe(CONFLICT);
      return work(FAKE_SESSION);
    }
  );
};

/** Have the next count of the playlist's items answer this. */
const holds = (itemCount: number): FakeQuery => {
  const counting = fakeQuery({ itemCount });
  playlists.findOne.mockReturnValueOnce(counting);
  return counting;
};

/** Have the next change of the counters go through. */
const countersChange = (): FakeQuery => {
  const changing = fakeQuery({ matchedCount: 1 });
  playlists.updateOne.mockReturnValueOnce(changing);
  return changing;
};

// The lookups of items are in `playlist-repository-lookups.spec.ts`.
describe('PlaylistRepository item writes', () => {
  beforeEach(() => {
    useFakeModels({ playlist: playlists, playlistItem: items });
  });

  describe('addItem', () => {
    it('stores the item last and counts it, all in one transaction', async () => {
      const counting = holds(3);
      const changing = countersChange();
      items.create.mockResolvedValueOnce([{ toObject: () => STORED }]);

      const result = await PlaylistRepository.addItem(PLAYLIST_ID, trackItem, CAP);

      expect(result).toMatchObject({ status: 'added', item: { id: ITEM_ID, sortOrder: 3 } });
      expect(playlists.findOne.mock.calls).toEqual([[{ _id: PLAYLIST_ID }, { itemCount: 1 }]]);
      expect(counting.chain).toEqual([['session', FAKE_SESSION], ['lean']]);
      expect(items.create.mock.calls).toEqual([
        [[{ ...trackItem, playlistId: PLAYLIST_ID, sortOrder: 3 }], { session: FAKE_SESSION }],
      ]);
      expect(playlists.updateOne.mock.calls).toEqual([
        [{ _id: PLAYLIST_ID }, { $inc: { itemCount: 1, totalDuration: 180 } }],
      ]);
      expect(changing.chain).toEqual([['session', FAKE_SESSION], ['orFail']]);
    });

    it('throws NOT_FOUND when the playlist is missing', async () => {
      playlists.findOne.mockReturnValueOnce(fakeQuery(null));

      await expect(PlaylistRepository.addItem(PLAYLIST_ID, trackItem, CAP)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
      expect(items.create).not.toHaveBeenCalled();
    });

    it('appends when the playlist sits one under the cap', async () => {
      holds(199);
      countersChange();
      items.create.mockResolvedValueOnce([{ toObject: () => STORED }]);

      expect(await PlaylistRepository.addItem(PLAYLIST_ID, trackItem, CAP)).toMatchObject({
        status: 'added',
      });
    });

    it('answers full, writing nothing, when the playlist holds maxItems', async () => {
      holds(200);

      expect(await PlaylistRepository.addItem(PLAYLIST_ID, trackItem, CAP)).toEqual({
        status: 'full',
      });
      expect([items.create.mock.calls, playlists.updateOne.mock.calls]).toEqual([[], []]);
    });

    it('answers for the count it reads when it runs again, after another write wins the conflict', async () => {
      runAgainOnConflict();
      holds(199);
      holds(200);
      items.create.mockRejectedValueOnce(CONFLICT);

      await expect(PlaylistRepository.addItem(PLAYLIST_ID, trackItem, CAP)).resolves.toEqual({
        status: 'full',
      });
    });
  });

  describe('removeItem', () => {
    // 3-item fixture; remove the middle item (sortOrder 1, duration 90).
    const middle = { _id: ITEM_ID, sortOrder: 1, duration: 90 };

    it('deletes the playlist’s own item, uncounts it and closes the order up, in one transaction', async () => {
      const deleting = fakeQuery(middle);
      const changing = countersChange();
      const closing = fakeQuery({ matchedCount: 1 });
      items.findOneAndDelete.mockReturnValueOnce(deleting);
      items.updateMany.mockReturnValueOnce(closing);

      await PlaylistRepository.removeItem(PLAYLIST_ID, ITEM_ID);

      expect(items.findOneAndDelete.mock.calls).toEqual([
        [{ _id: ITEM_ID, playlistId: PLAYLIST_ID }],
      ]);
      expect(playlists.updateOne.mock.calls).toEqual([
        [{ _id: PLAYLIST_ID }, { $inc: { itemCount: -1, totalDuration: -90 } }],
      ]);
      expect(items.updateMany.mock.calls).toEqual([
        [{ playlistId: PLAYLIST_ID, sortOrder: { $gt: 1 } }, { $inc: { sortOrder: -1 } }],
      ]);
      expect([deleting.chain, changing.chain, closing.chain]).toEqual([
        [['session', FAKE_SESSION], ['orFail'], ['lean']],
        [['session', FAKE_SESSION], ['orFail']],
        [['session', FAKE_SESSION]],
      ]);
    });

    it('rejects an item the playlist does not hold as not found, writing nothing', async () => {
      items.findOneAndDelete.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(PlaylistRepository.removeItem(PLAYLIST_ID, ITEM_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'NOT_FOUND',
      });
      expect(playlists.updateOne).not.toHaveBeenCalled();
    });

    it('goes through when it runs again after another write to the playlist wins the conflict', async () => {
      runAgainOnConflict();
      items.findOneAndDelete
        .mockReturnValueOnce(fakeQuery(null, CONFLICT))
        .mockReturnValueOnce(fakeQuery(middle));
      countersChange();
      items.updateMany.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await expect(PlaylistRepository.removeItem(PLAYLIST_ID, ITEM_ID)).resolves.toBeUndefined();
    });
  });

  describe('reorderItems', () => {
    it('writes every position in one batch, scoped to the playlist, in one transaction', async () => {
      items.bulkWrite.mockResolvedValueOnce({ matchedCount: 3 });

      await PlaylistRepository.reorderItems(PLAYLIST_ID, ['x', 'y', 'z']);

      expect(items.bulkWrite.mock.calls).toEqual([
        [
          ['x', 'y', 'z'].map((_id, sortOrder) => ({
            updateOne: {
              filter: { _id, playlistId: PLAYLIST_ID },
              update: { $set: { sortOrder } },
            },
          })),
          { session: FAKE_SESSION },
        ],
      ]);
    });

    it('is NOT_FOUND when an id names no item of the playlist', async () => {
      items.bulkWrite.mockResolvedValueOnce({ matchedCount: 2 });

      await expect(
        PlaylistRepository.reorderItems(PLAYLIST_ID, ['x', 'y', 'z'])
      ).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
    });
  });
});
