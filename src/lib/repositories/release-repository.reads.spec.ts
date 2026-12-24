/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';
import {
  AT,
  RELEASE_ID,
  answers,
  chainOf,
  creditsStored,
  fakes,
  relationsStored,
  storedRelease,
  useReleaseFakes,
} from '@/test-utils/release-rows';

import { equalsText } from './_internal/filter-kit';
import { playableFormatFilter } from './_internal/playable-formats';
import { listedRelease } from './_internal/visibility';
import { ReleaseRepository } from './release-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { release: releases, artistRelease: credits, artist: artists, image: images } = fakes;
const LISTED = { _id: RELEASE_ID, ...listedRelease.filter };

describe('ReleaseRepository reads', () => {
  beforeEach(() => useReleaseFakes());

  describe('findById', () => {
    it('reads a release with every relation, each in its order', async () => {
      answers(releases.findOne, storedRelease());
      creditsStored({ _id: 'artist-1', displayName: 'Ada', bio: 'A bio' });
      relationsStored();

      expect(await ReleaseRepository.findById(RELEASE_ID)).toMatchObject({
        id: RELEASE_ID,
        images: [{ id: 'image-1' }, { id: 'image-2' }],
        artistReleases: [{ position: 0, artist: { id: 'artist-1', bio: 'A bio' } }],
        digitalFormats: [{ id: 'format-1', files: [{ id: 'file-1' }] }],
        releaseUrls: [{ id: 'link-1', url: { platform: 'BANDCAMP' } }],
      });
      expect(releases.findOne.mock.calls).toEqual([[{ _id: RELEASE_ID }]]);
      const formats = fakes.releaseDigitalFormat.find;
      expect(formats.mock.calls).toEqual([[{ releaseId: RELEASE_ID }]]);
      const sorts = [images.find, credits.find, formats, fakes.releaseDigitalFormatFile.find];
      expect(sorts.map((method) => chainOf(method)[0])).toEqual([
        ['sort', { sortOrder: 1, _id: 1 }],
        ['sort', { position: 1, _id: 1 }],
        ['sort', { _id: 1 }],
        ['sort', { trackNumber: 1 }],
      ]);
    });

    it('returns null, reading no relation, when the release is not found', async () => {
      expect(await ReleaseRepository.findById(RELEASE_ID)).toBeNull();
      expect(images.find).not.toHaveBeenCalled();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      releases.findOne.mockImplementationOnce(() => fakeQuery(null, NO_SERVER));

      await expect(ReleaseRepository.findById(RELEASE_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('findPublishedWithTracks', () => {
    beforeEach(() => {
      answers(releases.findOne, storedRelease());
      creditsStored({ _id: 'artist-1', displayName: 'Ada', slug: 'never-sent' });
      relationsStored();
    });

    it('reads a listed release with its playable tracks and the credited names', async () => {
      const release = await ReleaseRepository.findPublishedWithTracks(RELEASE_ID);

      expect(release).toMatchObject({
        id: RELEASE_ID,
        images: [{ id: 'image-1' }, { id: 'image-2' }],
        digitalFormats: [{ id: 'format-1', files: [{ id: 'file-1' }] }],
        releaseUrls: [{ url: { platform: 'BANDCAMP' } }],
      });
      expect(release?.artistReleases).toEqual([
        {
          artist: {
            id: 'artist-1',
            firstName: null,
            middleName: null,
            surname: null,
            displayName: 'Ada',
            title: null,
            suffix: null,
            publishedOn: null,
            deletedOn: null,
          },
        },
      ]);
      expect([releases.findOne.mock.calls, fakes.releaseDigitalFormat.find.mock.calls]).toEqual([
        [[LISTED]],
        [[{ releaseId: RELEASE_ID, ...playableFormatFilter }]],
      ]);
    });

    it('also requires a credit by the public artist when given a slug', async () => {
      answers(artists.distinct, ['artist-1']);
      answers(credits.distinct, ['another-release']);

      expect(await ReleaseRepository.findPublishedWithTracks(RELEASE_ID, 'ada')).toBeNull();
      expect(credits.distinct.mock.calls[0]?.[0]).toBe('releaseId');
    });

    it('reads the release when the public artist is credited on it', async () => {
      answers(credits.distinct, [RELEASE_ID]);

      const release = await ReleaseRepository.findPublishedWithTracks(RELEASE_ID, 'ada');

      expect(release?.id).toBe(RELEASE_ID);
    });
  });

  describe('findPublishedCredits', () => {
    it('reads a listed release’s full credit order with each artist’s slug and gate', async () => {
      answers(releases.exists, { _id: RELEASE_ID });
      creditsStored({ _id: 'a', slug: 'ada', publishedOn: AT }, { _id: 'b', slug: 'bea' });

      expect(await ReleaseRepository.findPublishedCredits(RELEASE_ID)).toEqual({
        artistReleases: [
          { artist: { slug: 'ada', publishedOn: AT, deletedOn: null } },
          { artist: { slug: 'bea', publishedOn: null, deletedOn: null } },
        ],
      });
      expect(releases.exists.mock.calls).toEqual([[LISTED]]);
    });

    it('finds the credits when asked by the id in capitals', async () => {
      const stored = '507f1f77bcf86cd799439021';
      answers(releases.exists, { _id: stored });
      creditsStored({ _id: 'a', slug: 'ada' });

      const found = await ReleaseRepository.findPublishedCredits(stored.toUpperCase());

      expect(found?.artistReleases).toHaveLength(1);
    });

    it('returns null when the release is not listed', async () => {
      expect(await ReleaseRepository.findPublishedCredits(RELEASE_ID)).toBeNull();
    });
  });

  describe('findPublishedByArtistWithCovers', () => {
    it('maps the artist’s listed releases, newest first, to their first cover', async () => {
      answers(credits.distinct, [RELEASE_ID]);
      answers(releases.find, [storedRelease()]);
      relationsStored();

      expect(await ReleaseRepository.findPublishedByArtistWithCovers('artist-1')).toEqual([
        { id: RELEASE_ID, title: 'Test Album', releasedOn: AT, coverUrl: '1.webp' },
      ]);
      expect({
        credited: credits.distinct.mock.calls,
        asked: releases.find.mock.calls,
        chain: chainOf(releases.find),
      }).toEqual({
        credited: [['releaseId', { artistId: { $in: ['artist-1'] } }]],
        asked: [
          [
            { _id: { $in: [RELEASE_ID] }, ...listedRelease.filter },
            { _id: 1, title: 1, releasedOn: 1 },
          ],
        ],
        chain: [['sort', { releasedOn: -1 }], ['lean']],
      });
    });

    it('maps coverUrl to null when no image exists', async () => {
      answers(releases.find, [storedRelease()]);

      const [cover] = await ReleaseRepository.findPublishedByArtistWithCovers('artist-1');

      expect(cover.coverUrl).toBeNull();
    });
  });

  describe('title reads', () => {
    const NAMED = { _id: 1, title: 1 };

    it('finds a title whatever the case, with its publication and deletion', async () => {
      answers(releases.findOne, storedRelease());

      expect(await ReleaseRepository.findByTitleInsensitive('test album')).toEqual({
        id: RELEASE_ID,
        title: 'Test Album',
        publishedAt: AT,
        deletedOn: null,
      });
      expect(releases.findOne.mock.calls).toEqual([
        [{ title: equalsText('test album') }, { ...NAMED, publishedAt: 1, deletedOn: 1 }],
      ]);
    });

    it('finds a listed release’s title by id', async () => {
      answers(releases.findOne, storedRelease());

      expect(await ReleaseRepository.findPublishedTitleById(RELEASE_ID)).toEqual({
        id: RELEASE_ID,
        title: 'Test Album',
      });
      expect(releases.findOne.mock.calls).toEqual([[LISTED, NAMED]]);
    });

    it('finds a title by id whatever the publish state, or null', async () => {
      expect(await ReleaseRepository.findTitleById(RELEASE_ID)).toBeNull();
      expect(releases.findOne.mock.calls).toEqual([[{ _id: RELEASE_ID }, NAMED]]);
    });
  });

  describe('existsById', () => {
    it('returns true when a row is found', async () => {
      answers(releases.exists, { _id: RELEASE_ID });

      expect(await ReleaseRepository.existsById(RELEASE_ID)).toBe(true);
      expect(releases.exists.mock.calls).toEqual([[{ _id: RELEASE_ID }]]);
    });

    it('returns false when no row is found', async () => {
      expect(await ReleaseRepository.existsById(RELEASE_ID)).toBe(false);
    });
  });
});
