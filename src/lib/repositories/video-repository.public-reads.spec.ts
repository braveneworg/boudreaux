/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { publicVideoFilter } from './_internal/video-filter';
import { publicArtist } from './_internal/visibility';
import { VideoRepository, type VideoSummary } from './video-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const ARTIST_ID = 'a'.repeat(24);
const NOW = new Date('2026-10-01T12:00:00Z');
const visibleNow = publicVideoFilter(NOW);
const SUMMARY = { _id: 1, title: 1, artist: 1, durationSeconds: 1, posterUrl: 1, s3Key: 1 };

const videos = fakeModel();
const videoArtists = fakeModel();
const artists = fakeModel();

/** Have the next find answer these videos. */
const videosStored = (stored: object[] = []): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(stored);
  videos.find.mockReturnValueOnce(reading);
  return reading;
};

/** Have the artist's slug lead to the one video it is credited on. */
const creditStored = (): void => {
  artists.distinct.mockResolvedValueOnce([ARTIST_ID]);
  videoArtists.distinct.mockResolvedValueOnce([VIDEO_ID]);
};

describe('VideoRepository public reads', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    useFakeModels({ video: videos, videoArtist: videoArtists, artist: artists });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('findPublished', () => {
    it('takes the videos live now and not archived, with defaults (visibility gate)', async () => {
      const reading = videosStored([{ _id: VIDEO_ID }]);

      expect(await VideoRepository.findPublished({})).toHaveLength(1);
      expect(videos.find.mock.calls).toEqual([
        [{ archivedAt: null, publishedAt: { $ne: null, $lte: NOW } }],
      ]);
      expect(reading.chain).toEqual([
        ['sort', { releasedOn: -1 }],
        ['skip', 0],
        ['limit', 5],
        ['lean'],
      ]);
    });

    it('honors custom sort/skip/take', async () => {
      const reading = videosStored();

      await VideoRepository.findPublished({ sort: 'asc', skip: 5, take: 2 });

      expect(reading.chain).toEqual([
        ['sort', { releasedOn: 1 }],
        ['skip', 5],
        ['limit', 2],
        ['lean'],
      ]);
    });

    it('adds no search clause for an empty search', async () => {
      videosStored();

      await VideoRepository.findPublished({ search: '' });

      expect(videos.find.mock.calls).toEqual([[visibleNow]]);
    });

    // `/videos?artist=<slug>`: only the videos credited to that public artist.
    it('narrows to the video credits of the public artist with the slug, beside a search', async () => {
      creditStored();
      videosStored();

      await VideoRepository.findPublished({ artist: 'marguerite-ash', search: 'basement' });

      expect(artists.distinct.mock.calls).toEqual([
        ['_id', { slug: 'marguerite-ash', ...publicArtist.filter }],
      ]);
      expect(videoArtists.distinct.mock.calls).toEqual([
        ['videoId', { artistId: { $in: [ARTIST_ID] } }],
      ]);
      expect(videos.find.mock.calls).toEqual([
        [
          {
            ...visibleNow,
            $or: [{ title: containsText('basement') }, { artist: containsText('basement') }],
            _id: { $in: [VIDEO_ID] },
          },
        ],
      ]);
    });
  });

  // The `/videos` "(N videos)" label: the same filter as `findPublished`.
  describe('countPublished', () => {
    it('counts the visible, non-archived videos with no filters', async () => {
      videos.countDocuments.mockResolvedValueOnce(12);

      expect(await VideoRepository.countPublished({})).toBe(12);
      expect(videos.countDocuments.mock.calls).toEqual([[visibleNow]]);
    });

    it('counts with the search and the artist credit filter of the listing', async () => {
      const filters = { artist: 'marguerite-ash', search: 'basement' };
      creditStored();
      creditStored();
      videosStored();
      videos.countDocuments.mockResolvedValueOnce(2);

      await VideoRepository.findPublished(filters);
      await VideoRepository.countPublished(filters);

      expect(videos.countDocuments.mock.calls).toEqual(videos.find.mock.calls);
    });
  });

  describe('the lean reads', () => {
    const summary: VideoSummary = {
      id: VIDEO_ID,
      title: 'Test Video',
      artist: 'Test Artist',
      durationSeconds: 215,
      posterUrl: null,
      s3Key: 'videos/test.mp4',
    };
    const { id: _id, posterUrl: _posterUrl, ...fields } = summary;
    const stored = { ...fields, _id };

    it('findManyByIds fetches public videos by id, as summaries', async () => {
      videosStored([stored]);

      expect(await VideoRepository.findManyByIds([VIDEO_ID, ARTIST_ID])).toEqual([summary]);
      expect(videos.find.mock.calls).toEqual([
        [{ ...visibleNow, _id: { $in: [VIDEO_ID, ARTIST_ID] } }, SUMMARY],
      ]);
    });

    it('findManyByIds answers none when no ids match', async () => {
      videosStored();

      expect(await VideoRepository.findManyByIds([])).toEqual([]);
      expect(videos.find.mock.calls).toEqual([[{ ...visibleNow, _id: { $in: [] } }, SUMMARY]]);
    });

    it('searchPublished searches title/artist within public videos, by title, up to take', async () => {
      const reading = videosStored([stored]);

      expect(await VideoRepository.searchPublished('foo', 8)).toEqual([summary]);
      expect(videos.find.mock.calls).toEqual([
        [
          {
            ...visibleNow,
            $or: [{ title: containsText('foo') }, { artist: containsText('foo') }],
          },
          SUMMARY,
        ],
      ]);
      expect(reading.chain).toEqual([['sort', { title: 1 }], ['limit', 8], ['lean']]);
    });

    it('searchPublished returns an empty array when nothing matches', async () => {
      videosStored();

      expect(await VideoRepository.searchPublished('zzz', 8)).toEqual([]);
    });

    it('searchPublished answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await VideoRepository.searchPublished('foo', 0)).toEqual([]);
      expect(videos.find).not.toHaveBeenCalled();
    });
  });
});
