/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST,
  ARTIST_ID,
  artists,
  artistsRead,
  bioImages,
  listingFilter,
  storedArtist,
  useArtistAdminFakes,
} from '@/test-utils/artist-admin-rows';
import { fakeQuery } from '@/test-utils/fake-data-model';

import { artistFilter } from './_internal/artist-filter';
import { bioImageFilter } from './_internal/bio-media-filter';
import { containsText, isPresent } from './_internal/filter-kit';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const OTHER = '64b7f0c2a1b2c3d4e5f60b02';

describe('ArtistRepository admin listing', () => {
  beforeEach(useArtistAdminFakes);

  describe('findMany', () => {
    it('reads the newest first with default paging, and asks which have a chosen image', async () => {
      const query = artistsRead(storedArtist());

      await ArtistRepository.findMany({});

      expect(query.chain).toEqual([
        ['sort', { createdAt: -1 }],
        ['skip', 0],
        ['limit', 50],
        ['lean'],
      ]);
      expect(bioImages.distinct.mock.calls).toEqual([
        ['artistId', { artistId: { $in: [ARTIST_ID] }, ...bioImageFilter.chosen }],
      ]);
    });

    // ADR-0019: the listing says whether a display image is chosen; the rows
    // themselves stay in the repository.
    it('maps the chosen display image to a flag, with the admin relations', async () => {
      artistsRead(storedArtist(), storedArtist({ _id: OTHER }));
      bioImages.distinct.mockReturnValueOnce(fakeQuery([ARTIST]));

      const result = await ArtistRepository.findMany({});

      expect(
        result.map(({ id, hasDisplayImage, labels, urls, releases }) => [
          id,
          hasDisplayImage,
          labels,
          urls,
          releases,
        ])
      ).toEqual([
        [ARTIST_ID, true, [], [], []],
        [OTHER, false, [], [], []],
      ]);
    });

    it('excludes soft-deleted artists by default (null-safe)', async () => {
      await ArtistRepository.findMany({});

      expect(listingFilter()).toEqual({ $and: [artistFilter.notDeleted] });
    });

    it('includes soft-deleted artists when deleted=true', async () => {
      await ArtistRepository.findMany({ deleted: true });

      expect(listingFilter()).toEqual({});
    });

    it('filters to published artists when published=true', async () => {
      await ArtistRepository.findMany({ deleted: true, published: true });

      expect(listingFilter()).toEqual({ $and: [isPresent('publishedOn')] });
    });

    it('filters to unpublished artists when published=false', async () => {
      await ArtistRepository.findMany({ deleted: true, published: false });

      expect(listingFilter()).toEqual({ $and: [artistFilter.unpublished] });
    });

    it('adds a case-insensitive search OR across name fields', async () => {
      await ArtistRepository.findMany({ deleted: true, search: 'foo' });

      const contains = containsText('foo');
      expect(listingFilter()).toEqual({
        $and: [
          {
            $or: [
              { firstName: contains },
              { middleName: contains },
              { surname: contains },
              { displayName: contains },
              { title: contains },
              { suffix: contains },
              { slug: contains },
            ],
          },
        ],
      });
    });

    it('requires every word of a multi-word search to match some name field', async () => {
      await ArtistRepository.findMany({ deleted: true, search: 'Dr. John Smith' });

      // Safe: a search filter is an `$and` of one `$or` of name fields per token.
      const { $and } = listingFilter() as { $and: Array<{ $or: Array<{ firstName?: unknown }> }> };
      expect($and.map(({ $or }) => $or[0]?.firstName)).toEqual([
        containsText('Dr'),
        containsText('John'),
        containsText('Smith'),
      ]);
    });

    it('omits the search clause when the search holds nothing searchable', async () => {
      await ArtistRepository.findMany({ deleted: true, search: ' . - ' });

      expect(listingFilter()).toEqual({});
    });
  });

  describe('count', () => {
    it('counts every artist that is not deleted when no filter is given', async () => {
      artists.countDocuments.mockReturnValueOnce(fakeQuery(7));

      const result = await ArtistRepository.count();

      expect(result).toBe(7);
      expect(artists.countDocuments.mock.calls).toEqual([[{ $and: [artistFilter.notDeleted] }]]);
    });

    it.each([
      ['published', true, isPresent('publishedOn')],
      ['unpublished', false, artistFilter.unpublished],
    ])('counts only %s artists', async (_, published, clause) => {
      artists.countDocuments.mockReturnValueOnce(fakeQuery(3));

      await ArtistRepository.count({ published });

      expect(artists.countDocuments.mock.calls).toEqual([
        [{ $and: [artistFilter.notDeleted, clause] }],
      ]);
    });
  });

  describe('listVocabularySource', () => {
    it('filters soft-deleted artists with the null-safe filter', async () => {
      await ArtistRepository.listVocabularySource('genres');

      expect(listingFilter()).toEqual(artistFilter.notDeleted);
    });

    it.each(['genres', 'tags'] as const)('reads only the %s column', async (field) => {
      await ArtistRepository.listVocabularySource(field);

      expect(artists.find.mock.calls[0]?.[1]).toEqual({ [field]: 1 });
    });

    it('returns the raw un-split column values', async () => {
      artistsRead(
        storedArtist({ genres: 'indie-rock,post-punk' }),
        storedArtist({ genres: 'noise' })
      );

      expect(await ArtistRepository.listVocabularySource('genres')).toEqual([
        'indie-rock,post-punk',
        'noise',
      ]);
    });

    it('drops rows whose column is empty or absent', async () => {
      artistsRead(
        storedArtist({ genres: 'noise' }),
        storedArtist({ genres: null }),
        storedArtist({ genres: '' }),
        storedArtist()
      );

      expect(await ArtistRepository.listVocabularySource('genres')).toEqual(['noise']);
    });

    it('includes unpublished artists, so admin vocabulary is complete', async () => {
      await ArtistRepository.listVocabularySource('genres');

      expect(listingFilter()).not.toHaveProperty('publishedOn');
    });
  });
});
