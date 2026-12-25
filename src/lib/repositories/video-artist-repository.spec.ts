/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_SERVER,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { VideoArtistRepository } from './video-artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const ARTIST_ID = 'a'.repeat(24);
const GUEST_ID = 'b'.repeat(24);

const credits = fakeModel();
const artists = fakeModel();

describe('VideoArtistRepository', () => {
  beforeEach(() => {
    useFakeModels({ videoArtist: credits, artist: artists });
  });

  describe('replaceForVideo', () => {
    it('deletes the existing join rows then stores the new batch, in one transaction', async () => {
      const deleting = fakeQuery({ deletedCount: 2 });
      credits.deleteMany.mockReturnValueOnce(deleting);

      await VideoArtistRepository.replaceForVideo(VIDEO_ID, [
        { artistId: ARTIST_ID, role: 'PRIMARY', sortOrder: 0 },
        { artistId: GUEST_ID, role: 'FEATURED', sortOrder: 1 },
      ]);

      expect(credits.deleteMany.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
      expect(deleting.chain).toEqual([['session', FAKE_SESSION]]);
      expect(credits.insertMany.mock.calls).toEqual([
        [
          [
            { artistId: ARTIST_ID, role: 'PRIMARY', sortOrder: 0, videoId: VIDEO_ID },
            { artistId: GUEST_ID, role: 'FEATURED', sortOrder: 1, videoId: VIDEO_ID },
          ],
          { session: FAKE_SESSION },
        ],
      ]);
      expect(credits.deleteMany).toHaveBeenCalledBefore(credits.insertMany);
    });

    it('stores nothing for an empty batch', async () => {
      credits.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await VideoArtistRepository.replaceForVideo(VIDEO_ID, []);

      expect(credits.deleteMany).toHaveBeenCalledTimes(1);
      expect(credits.insertMany).not.toHaveBeenCalled();
    });
  });

  describe('findByVideoId', () => {
    const lead = { _id: 'c1', artistId: ARTIST_ID, role: 'PRIMARY', sortOrder: 0 };
    const guest = { _id: 'c2', artistId: GUEST_ID, role: 'FEATURED', sortOrder: 1 };
    const ceschi = { _id: ARTIST_ID, displayName: 'Ceschi', firstName: 'F', surname: 'Ramos' };

    it('answers each credit with its artist identity, ordered by sortOrder', async () => {
      const reading = fakeQuery([lead]);
      credits.find.mockReturnValueOnce(reading);
      artists.find.mockReturnValueOnce(fakeQuery([ceschi]));

      const result = await VideoArtistRepository.findByVideoId(VIDEO_ID);

      expect(result).toEqual([
        {
          artistId: ARTIST_ID,
          role: 'PRIMARY',
          sortOrder: 0,
          artist: {
            displayName: 'Ceschi',
            firstName: 'F',
            middleName: null,
            surname: 'Ramos',
            akaNames: null,
            bornOn: null,
          },
        },
      ]);
      expect(credits.find.mock.calls).toEqual([
        [{ videoId: VIDEO_ID }, { artistId: 1, role: 1, sortOrder: 1 }],
      ]);
      expect(reading.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
      expect(artists.find.mock.calls).toEqual([
        [
          { _id: { $in: [ARTIST_ID] } },
          { displayName: 1, firstName: 1, middleName: 1, surname: 1, akaNames: 1, bornOn: 1 },
        ],
      ]);
    });

    it('leaves out a credit whose artist is not stored', async () => {
      credits.find.mockReturnValueOnce(fakeQuery([guest, lead]));
      artists.find.mockReturnValueOnce(fakeQuery([ceschi]));

      const result = await VideoArtistRepository.findByVideoId(VIDEO_ID);

      expect(result.map(({ artistId }) => artistId)).toEqual([ARTIST_ID]);
    });
  });

  describe('deleteByVideoId', () => {
    it('deletes every join row for the video', async () => {
      credits.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 3 }));

      await VideoArtistRepository.deleteByVideoId(VIDEO_ID);

      expect(credits.deleteMany.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      credits.deleteMany.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(VideoArtistRepository.deleteByVideoId(VIDEO_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });
});
