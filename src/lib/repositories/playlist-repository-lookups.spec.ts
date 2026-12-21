/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { PlaylistRepository } from './playlist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const OTHER_OWNER_ID = 'b'.repeat(24);
const PLAYLIST_ID = 'c'.repeat(24);
const ITEM_ID = 'd'.repeat(24);
const TRACK_ID = 'f'.repeat(24);
const VIDEO_ID = '1'.repeat(24);
const STORED = {
  _id: ITEM_ID,
  playlistId: PLAYLIST_ID,
  itemType: 'track',
  trackFileId: TRACK_ID,
  title: 'Song One',
  artistName: 'Artist One',
  sortOrder: 3,
};

const playlists = fakeModel();
const items = fakeModel();

describe('PlaylistRepository item lookups', () => {
  beforeEach(() => {
    useFakeModels({ playlist: playlists, playlistItem: items });
  });

  describe('findDuplicateItem', () => {
    it.each([{ trackFileId: TRACK_ID }, { videoId: VIDEO_ID }])(
      'matches in the playlist on the id the ref carries: %o',
      async (ref) => {
        const reading = fakeQuery(STORED);
        items.findOne.mockReturnValueOnce(reading);

        expect(await PlaylistRepository.findDuplicateItem(PLAYLIST_ID, ref)).toMatchObject({
          id: ITEM_ID,
          playlistId: PLAYLIST_ID,
        });
        expect(items.findOne.mock.calls).toEqual([[{ playlistId: PLAYLIST_ID, ...ref }]]);
        expect(reading.chain).toEqual([['sort', { _id: 1 }], ['lean']]);
      }
    );

    it('returns null when nothing matches', async () => {
      items.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(
        await PlaylistRepository.findDuplicateItem(PLAYLIST_ID, { videoId: VIDEO_ID })
      ).toBeNull();
    });

    it('returns null without querying when the ref carries neither id', async () => {
      expect(await PlaylistRepository.findDuplicateItem(PLAYLIST_ID, {})).toBeNull();
      expect(items.findOne).not.toHaveBeenCalled();
    });
  });

  describe('searchPublicTrackItems', () => {
    it('finds tracks of public playlists that are not the caller’s, each with its playlist', async () => {
      const reading = fakeQuery([STORED]);
      playlists.find.mockReturnValueOnce(fakeQuery([{ _id: PLAYLIST_ID, title: 'Mix' }]));
      items.find.mockReturnValueOnce(reading);

      const found = await PlaylistRepository.searchPublicTrackItems('song', OTHER_OWNER_ID, 8);

      expect(found).toMatchObject([{ id: ITEM_ID, playlist: { id: PLAYLIST_ID, title: 'Mix' } }]);
      expect(playlists.find.mock.calls).toEqual([
        [
          { isPublic: true, ownerId: { $ne: OTHER_OWNER_ID } },
          { _id: 1, title: 1 },
        ],
      ]);
      expect(items.find.mock.calls).toEqual([
        [
          {
            playlistId: { $in: [PLAYLIST_ID] },
            itemType: 'track',
            title: containsText('song'),
          },
        ],
      ]);
      expect(reading.chain).toEqual([['sort', { _id: 1 }], ['limit', 8], ['lean']]);
    });

    it('leaves out an item whose playlist it did not read', async () => {
      playlists.find.mockReturnValueOnce(fakeQuery([]));
      items.find.mockReturnValueOnce(fakeQuery([STORED]));

      expect(await PlaylistRepository.searchPublicTrackItems('song', OTHER_OWNER_ID, 8)).toEqual(
        []
      );
    });

    it('answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await PlaylistRepository.searchPublicTrackItems('song', OTHER_OWNER_ID, 0)).toEqual(
        []
      );
      expect(items.find).not.toHaveBeenCalled();
    });
  });
});
