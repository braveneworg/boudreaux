/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { VideoListFilters } from '@/lib/types/domain/video';
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { liveVideoFilter, videoFilter } from './_internal/video-filter';
import { VideoRepository } from './video-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const ARTIST_ID = 'a'.repeat(24);
const { notArchived, archived, published, draft } = videoFilter;
const NOW = new Date('2026-10-01T12:00:00Z');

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

describe('VideoRepository listings', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    useFakeModels({ video: videos, videoArtist: videoArtists, artist: artists });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('findMany', () => {
    it('uses default sort (releasedOn desc) and default pagination', async () => {
      const reading = videosStored([{ _id: VIDEO_ID, title: 'Test Video' }]);

      expect(await VideoRepository.findMany({})).toEqual([
        expect.objectContaining({ id: VIDEO_ID, title: 'Test Video', releasedOn: null }),
      ]);
      expect(reading.chain).toEqual([
        ['sort', { releasedOn: -1 }],
        ['skip', 0],
        ['limit', 5],
        ['lean'],
      ]);
    });

    it.each<[string, VideoListFilters, object]>([
      ['excludes archived videos by default', {}, notArchived],
      ['excludes archived videos when archived=false', { archived: false }, notArchived],
      ['shows only archived videos when archived=true', { archived: true }, archived],
      [
        'filters to dated videos, scheduled or live, when published=true',
        { published: true },
        { ...notArchived, ...published },
      ],
      [
        'filters to drafts when published=false',
        { published: false },
        { ...notArchived, ...draft },
      ],
      ['adds no publish clause when published=null', { published: null }, notArchived],
      [
        'takes the videos live at visibleAt, whatever published says',
        { visibleAt: NOW, published: false },
        { ...notArchived, ...liveVideoFilter(NOW) },
      ],
      [
        'searches title, artist and description, whatever the case',
        { search: 'foo' },
        {
          ...notArchived,
          $or: [
            { title: containsText('foo') },
            { artist: containsText('foo') },
            { description: containsText('foo') },
          ],
        },
      ],
    ])('%s', async (_case, filters, filter) => {
      videosStored();

      await VideoRepository.findMany(filters);

      expect(videos.find.mock.calls).toEqual([[filter]]);
    });

    it('narrows to the videos an artist is credited on', async () => {
      creditStored();
      videosStored();

      await VideoRepository.findMany({ artist: 'marguerite-ash' });

      expect(videos.find.mock.calls).toEqual([[{ ...notArchived, _id: { $in: [VIDEO_ID] } }]]);
    });

    it.each([
      ['asc', 1],
      ['desc', -1],
    ] as const)('sorts %s when asked to', async (sort, direction) => {
      const reading = videosStored();

      await VideoRepository.findMany({ sort });

      expect(reading.chain).toContainEqual(['sort', { releasedOn: direction }]);
    });

    it('honors custom pagination', async () => {
      const reading = videosStored();

      await VideoRepository.findMany({ skip: 10, take: 3 });

      expect(reading.chain).toEqual(
        expect.arrayContaining([
          ['skip', 10],
          ['limit', 3],
        ])
      );
    });

    it('answers no video for a page of none, which MongoDB would read as no limit', async () => {
      expect(await VideoRepository.findMany({ take: 0 })).toEqual([]);
      expect(videos.find).not.toHaveBeenCalled();
    });
  });

  describe('count', () => {
    it.each([
      ['all videos with no filters', undefined, {}],
      ['only visible-now videos when published=true', { published: true }, liveVideoFilter(NOW)],
      ['only unpublished videos when published=false', { published: false }, draft],
    ])('counts %s', async (_case, filters, filter) => {
      videos.countDocuments.mockResolvedValueOnce(7);

      expect(await VideoRepository.count(filters)).toBe(7);
      expect(videos.countDocuments.mock.calls).toEqual([[filter]]);
    });
  });
});
