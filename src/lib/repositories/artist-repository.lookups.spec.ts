/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  AT,
  artists,
  storedArtist,
  useArtistAdminFakes,
} from '@/test-utils/artist-admin-rows';
import { fakeQuery } from '@/test-utils/fake-data-model';

import { artistFilter } from './_internal/artist-filter';
import { equalsText } from './_internal/filter-kit';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const NAME_PROJECTION = { _id: 1, displayName: 1, firstName: 1, surname: 1 };
const MATCH = { id: ARTIST_ID, displayName: 'Ceschi', firstName: 'David', surname: 'Ramos' };

const findsById = (stored: Record<string, unknown> | null): void => {
  artists.findById.mockReturnValueOnce(fakeQuery(stored));
};

describe('ArtistRepository lookups', () => {
  beforeEach(useArtistAdminFakes);

  describe('findById', () => {
    it('finds an artist by id with no relations, absent fields read as null', async () => {
      findsById(storedArtist());

      const result = await ArtistRepository.findById(ARTIST_ID);

      expect(artists.findById.mock.calls).toEqual([[ARTIST_ID]]);
      expect(result).toMatchObject({ id: ARTIST_ID, slug: 'ceschi', createdAt: AT, bio: null });
      expect(result).not.toHaveProperty('labels');
    });
  });

  describe('existsById', () => {
    it('is true when an artist has the id, read through its id alone', async () => {
      findsById(storedArtist());

      expect(await ArtistRepository.existsById(ARTIST_ID)).toBe(true);
      expect(artists.findById.mock.calls).toEqual([[ARTIST_ID, { _id: 1 }]]);
    });

    it('is false when no artist has the id', async () => {
      await expect(ArtistRepository.existsById('missing')).resolves.toBe(false);
    });
  });

  describe('findNameById', () => {
    it('reads only the name projection', async () => {
      findsById(storedArtist({ displayName: 'Ceschi' }));

      const result = await ArtistRepository.findNameById(ARTIST_ID);

      expect(result).toEqual(MATCH);
      expect(artists.findById.mock.calls).toEqual([[ARTIST_ID, NAME_PROJECTION]]);
    });

    it('returns null when no artist has the id', async () => {
      await expect(ArtistRepository.findNameById('missing')).resolves.toBeNull();
    });
  });

  describe('findByNameKeys', () => {
    const keys = { slug: 'ceschi', displayName: 'Ceschi', firstName: 'David', surname: 'Ramos' };
    const bySlug = [{ slug: 'ceschi', ...artistFilter.notDeleted }, NAME_PROJECTION];
    const byDisplayName = [
      { displayName: equalsText('Ceschi'), ...artistFilter.notDeleted },
      NAME_PROJECTION,
    ];
    const byName = [
      { firstName: equalsText('David'), surname: equalsText('Ramos'), ...artistFilter.notDeleted },
      NAME_PROJECTION,
    ];
    /** Have the lookups answer nothing `misses` times, then the match. */
    const matchAfter = (misses: number): void => {
      for (let miss = 0; miss < misses; miss += 1) {
        artists.findOne.mockReturnValueOnce(fakeQuery(null));
      }
      artists.findOne.mockReturnValueOnce(fakeQuery(storedArtist({ displayName: 'Ceschi' })));
    };

    it('returns the slug match without reading the other keys', async () => {
      matchAfter(0);

      expect(await ArtistRepository.findByNameKeys(keys)).toEqual(MATCH);
      expect(artists.findOne.mock.calls).toEqual([bySlug]);
    });

    it('falls back to a case-insensitive display name match', async () => {
      matchAfter(1);

      expect(await ArtistRepository.findByNameKeys(keys)).toEqual(MATCH);
      expect(artists.findOne.mock.calls).toEqual([bySlug, byDisplayName]);
    });

    it('falls back to a case-insensitive first name and surname match', async () => {
      matchAfter(2);

      expect(await ArtistRepository.findByNameKeys(keys)).toEqual(MATCH);
      expect(artists.findOne.mock.calls).toEqual([bySlug, byDisplayName, byName]);
    });

    it('returns null when no key matches', async () => {
      await expect(ArtistRepository.findByNameKeys(keys)).resolves.toBeNull();
      expect(artists.findOne).toHaveBeenCalledTimes(3);
    });

    it('skips an empty slug and an empty display name', async () => {
      matchAfter(0);

      expect(await ArtistRepository.findByNameKeys({ ...keys, slug: '', displayName: '' })).toEqual(
        MATCH
      );
      expect(artists.findOne.mock.calls).toEqual([byName]);
    });

    it('skips the name pair when the first name is empty', async () => {
      const result = await ArtistRepository.findByNameKeys({ ...keys, firstName: '' });

      expect(result).toBeNull();
      expect(artists.findOne.mock.calls).toEqual([bySlug, byDisplayName]);
    });

    it.each([
      ['an empty surname', { firstName: 'Ceschi', surname: '' }],
      ['an absent surname', { firstName: 'Ceschi' }],
    ])('compares %s as the empty surname of a one-word name', async (_label, nameKeys) => {
      matchAfter(0);

      await ArtistRepository.findByNameKeys(nameKeys);

      expect(artists.findOne.mock.calls).toEqual([
        [
          { firstName: equalsText('Ceschi'), surname: equalsText(''), ...artistFilter.notDeleted },
          NAME_PROJECTION,
        ],
      ]);
    });

    it('reads only the slug when only a slug is given', async () => {
      const result = await ArtistRepository.findByNameKeys({ slug: 'ceschi' });

      expect(result).toBeNull();
      expect(artists.findOne.mock.calls).toEqual([bySlug]);
    });
  });
});
