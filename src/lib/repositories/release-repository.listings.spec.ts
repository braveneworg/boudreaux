/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  AT,
  RELEASE_ID,
  answers,
  chainOf,
  creditsStored,
  fakes,
  storedRelease,
  useReleaseFakes,
} from '@/test-utils/release-rows';

import { containsText } from './_internal/filter-kit';
import { listedRelease } from './_internal/visibility';
import { ReleaseRepository } from './release-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { release: releases, artistRelease: credits, artist: artists } = fakes;
const NOT_DELETED = { deletedOn: null };

/** The filter the one release query was given. */
const filterAsked = (): unknown => releases.find.mock.calls[0]?.[0];

describe('ReleaseRepository listings', () => {
  beforeEach(() => useReleaseFakes());

  describe('findMany', () => {
    it('pages the newest stored first, with three covers and the full credits', async () => {
      answers(releases.find, [storedRelease()]);
      creditsStored({ _id: 'artist-1', displayName: 'Ada' }, { _id: 'artist-2' });
      answers(
        fakes.image.find,
        [1, 2, 3, 4].map((n) => ({ _id: `image-${n}`, releaseId: RELEASE_ID, sortOrder: n }))
      );

      const [release] = await ReleaseRepository.findMany({});

      expect(release).toMatchObject({
        id: RELEASE_ID,
        notes: [],
        images: [{ id: 'image-1' }, { id: 'image-2' }, { id: 'image-3' }],
        artistReleases: [
          { artistId: 'artist-1', artist: { displayName: 'Ada', bio: null } },
          { artistId: 'artist-2' },
        ],
      });
      expect(release.images).toHaveLength(3);
      expect(chainOf(releases.find)).toEqual([
        ['sort', { createdAt: -1, _id: -1 }],
        ['skip', 0],
        ['limit', 50],
        ['lean'],
      ]);
    });

    it('reads no formats, files or links: the grid never renders them', async () => {
      answers(releases.find, [storedRelease()]);

      const [release] = await ReleaseRepository.findMany({});

      expect(release).not.toHaveProperty('digitalFormats');
      expect(
        [fakes.releaseDigitalFormat.find, fakes.releaseUrl.find].map((m) => m.mock.calls)
      ).toEqual([[], []]);
    });

    it('honors custom pagination', async () => {
      await ReleaseRepository.findMany({ skip: 10, take: 5 });

      expect(chainOf(releases.find)).toEqual(
        expect.arrayContaining([
          ['skip', 10],
          ['limit', 5],
        ])
      );
    });

    it.each([
      ['leaves soft-deleted releases out by default', {}, NOT_DELETED],
      ['includes soft-deleted releases when asked', { deleted: true }, {}],
      ['restricts to the given ids', { ids: ['a'] }, { ...NOT_DELETED, _id: { $in: ['a'] } }],
      ['matches nothing for an empty id list', { ids: [] }, { ...NOT_DELETED, _id: { $in: [] } }],
      ['filters to published', { published: true }, { ...NOT_DELETED, publishedAt: { $ne: null } }],
      ['filters to unpublished', { published: false }, { ...NOT_DELETED, publishedAt: null }],
      ['does not filter by an empty artist list', { artistIds: [] }, NOT_DELETED],
      [
        'searches title, catalog number and description',
        { search: 'a.b' },
        {
          ...NOT_DELETED,
          $or: [
            { title: containsText('a.b') },
            { catalogNumber: containsText('a.b') },
            { description: containsText('a.b') },
          ],
        },
      ],
    ])('%s', async (_name, filters, expected) => {
      await ReleaseRepository.findMany(filters);

      expect(filterAsked()).toEqual(expected);
    });

    it('filters by the releases that credit the given artists', async () => {
      answers(credits.distinct, ['a', 'b']);

      await ReleaseRepository.findMany({ artistIds: ['artist-1'] });

      expect(credits.distinct.mock.calls).toEqual([
        ['releaseId', { artistId: { $in: ['artist-1'] } }],
      ]);
      expect(filterAsked()).toEqual({ ...NOT_DELETED, _id: { $in: ['a', 'b'] } });
    });

    it('keeps a credited id given in capitals', async () => {
      answers(credits.distinct, ['ab12']);

      await ReleaseRepository.findMany({ artistIds: ['artist-1'], ids: ['AB12'] });

      expect(filterAsked()).toEqual({ ...NOT_DELETED, _id: { $in: ['AB12'] } });
    });

    it('keeps only the given ids that also credit the given artists', async () => {
      answers(credits.distinct, ['a', 'b']);

      await ReleaseRepository.findMany({ artistIds: ['artist-1'], ids: ['b', 'c'] });

      expect(filterAsked()).toEqual({ ...NOT_DELETED, _id: { $in: ['b'] } });
    });
  });

  describe('findIdsWithoutByline', () => {
    it('answers the listed releases whose album artist is hidden or missing', async () => {
      const [shown, hidden, bare] = ['shown', 'hidden', 'bare'];
      answers(releases.distinct, [shown, hidden, bare]);
      answers(credits.find, [
        { _id: '1', releaseId: shown, artistId: 'public', position: 0 },
        { _id: '2', releaseId: shown, artistId: 'private', position: 1 },
        { _id: '3', releaseId: hidden, artistId: 'private', position: 0 },
        { _id: '4', releaseId: hidden, artistId: 'public', position: 1 },
      ]);
      answers(artists.find, [{ _id: 'public', publishedOn: AT }, { _id: 'private' }]);

      expect(await ReleaseRepository.findIdsWithoutByline()).toEqual([hidden, bare]);
      expect(releases.distinct.mock.calls).toEqual([['_id', listedRelease.filter]]);
      expect(chainOf(credits.find)[0]).toEqual(['sort', { position: 1, _id: 1 }]);
      expect(artists.find.mock.calls[0]?.[1]).toEqual({ publishedOn: 1, deletedOn: 1 });
    });
  });

  describe('count', () => {
    it.each([
      ['every release not deleted', undefined, NOT_DELETED],
      [
        'only published releases',
        { published: true },
        { ...NOT_DELETED, publishedAt: { $ne: null } },
      ],
      ['only unpublished releases', { published: false }, { ...NOT_DELETED, publishedAt: null }],
    ])('counts %s', async (_name, filters, expected) => {
      answers(releases.countDocuments, 7);

      expect(await ReleaseRepository.count(filters)).toBe(7);
      expect(releases.countDocuments.mock.calls).toEqual([[expected]]);
    });
  });
});
