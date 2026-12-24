/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';
import {
  AT,
  ROW,
  fakes,
  hex,
  oid,
  rowOf,
  storedRow,
  useFeaturedFakes,
} from '@/test-utils/featured-artist-rows';

import { featuredArtistWhere, featuredWindowAt } from './_internal/featured-artist-filter';
import { containsText } from './_internal/filter-kit';
import { publicArtist } from './_internal/visibility';
import { FeaturedArtistRepository } from './featured-artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { featuredArtist: rows, artist: artists, release: releases } = fakes;
const ROW_SORT = { position: 1, featuredOn: -1 };

/** Have the next row read answer these stored rows, and return its query. */
const rowsRead = (...stored: Array<Record<string, unknown>>): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(stored);
  rows.find.mockReturnValueOnce(query);
  return query;
};

describe('FeaturedArtistRepository reads', () => {
  beforeEach(useFeaturedFakes);

  describe('findFeatured', () => {
    const date = new Date('2024-07-01');

    it('reads the published rows in the window at the date, by position then newest, up to take', async () => {
      const query = rowsRead(
        storedRow({ _id: oid(1) }),
        storedRow({ _id: oid(2) }),
        storedRow({ _id: oid(3) })
      );

      const found = await FeaturedArtistRepository.findFeatured(date, 2);

      expect(rows.find.mock.calls).toEqual([
        [{ ...featuredArtistWhere.published, ...featuredWindowAt(date) }],
      ]);
      expect(query.chain).toEqual([['sort', ROW_SORT], ['lean']]);
      expect(found).toEqual([rowOf({ id: hex(1) }), rowOf({ id: hex(2) })]);
    });

    it('drops a row whose artists are all hidden and keeps a row that names none', async () => {
      rowsRead(storedRow({ _id: oid(1) }), storedRow({ _id: oid(2) }), storedRow({ _id: oid(3) }));
      artists.find.mockReturnValueOnce(
        fakeQuery([
          { _id: oid(11), featuredArtistId: oid(1), publishedOn: null },
          { _id: oid(13), featuredArtistId: oid(3), publishedOn: AT },
        ])
      );

      const found = await FeaturedArtistRepository.findFeatured(date, 5);

      expect(found.map(({ id }) => id)).toEqual([hex(2), hex(3)]);
    });

    it('names public artists only', async () => {
      rowsRead(storedRow());

      await FeaturedArtistRepository.findFeatured(date, 5);

      expect(artists.find.mock.calls.at(-1)?.[0]).toEqual({
        featuredArtistId: { $in: [hex(ROW)] },
        ...publicArtist.filter,
      });
    });

    it('selects the release date, which a spotlight card shows as the year', async () => {
      rowsRead(storedRow({ releaseId: oid(5) }));
      releases.find.mockReturnValueOnce(
        fakeQuery([{ _id: oid(5), title: 'T', coverArt: 'c', releasedOn: AT }])
      );

      const [found] = await FeaturedArtistRepository.findFeatured(date, 5);

      expect(releases.find.mock.calls[0]?.[1]).toHaveProperty('releasedOn', 1);
      expect(found?.release).toEqual({
        id: hex(5),
        title: 'T',
        coverArt: 'c',
        releasedOn: AT,
        images: [],
      });
    });

    it('leaves the admin read unfiltered, so an admin still sees hidden artists', async () => {
      rows.findById.mockReturnValueOnce(fakeQuery(storedRow()));

      await FeaturedArtistRepository.findById(hex(ROW));

      expect(artists.find.mock.calls[0]?.[0]).toEqual({ featuredArtistId: { $in: [hex(ROW)] } });
    });
  });

  describe('findAll', () => {
    it('reads with default pagination and ordering and an empty filter', async () => {
      const query = rowsRead(storedRow());

      const found = await FeaturedArtistRepository.findAll({});

      expect(found).toEqual([rowOf()]);
      expect(rows.find.mock.calls).toEqual([[{}]]);
      expect(query.chain).toEqual([['sort', ROW_SORT], ['skip', 0], ['limit', 50], ['lean']]);
    });

    it('adds a case-insensitive search across name and description', async () => {
      rowsRead();

      await FeaturedArtistRepository.findAll({ search: 'jazz' });

      expect(rows.find.mock.calls[0]?.[0]).toEqual({
        $or: [{ displayName: containsText('jazz') }, { description: containsText('jazz') }],
      });
    });

    it('filters to published featured artists when published=true', async () => {
      rowsRead();

      await FeaturedArtistRepository.findAll({ published: true });

      expect(rows.find.mock.calls[0]?.[0]).toEqual(featuredArtistWhere.published);
    });

    it('filters to unpublished featured artists when published=false', async () => {
      rowsRead();

      await FeaturedArtistRepository.findAll({ published: false });

      expect(rows.find.mock.calls[0]?.[0]).toEqual(featuredArtistWhere.unpublished);
    });

    it('applies no soft-delete constraint (model has no deletedOn)', async () => {
      rowsRead();

      await FeaturedArtistRepository.findAll({ deleted: false });

      expect(rows.find.mock.calls[0]?.[0]).toEqual({});
    });

    it('applies pagination when provided', async () => {
      const query = rowsRead();

      await FeaturedArtistRepository.findAll({ skip: 10, take: 20 });

      expect(query.chain).toEqual([['sort', ROW_SORT], ['skip', 10], ['limit', 20], ['lean']]);
    });
  });

  describe('count', () => {
    it('counts all featured artists with no filter', async () => {
      rows.countDocuments.mockReturnValueOnce(fakeQuery(7));

      const counted = await FeaturedArtistRepository.count();

      expect([counted, rows.countDocuments.mock.calls]).toEqual([7, [[{}]]]);
    });

    it('counts only published featured artists when published=true', async () => {
      await FeaturedArtistRepository.count({ published: true });

      expect(rows.countDocuments.mock.calls).toEqual([[featuredArtistWhere.published]]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      rows.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(FeaturedArtistRepository.count()).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('findById', () => {
    it('reads the row by id with the records it names', async () => {
      rows.findById.mockReturnValueOnce(fakeQuery(storedRow({ displayName: 'Test' })));
      artists.find.mockReturnValueOnce(
        fakeQuery([
          { _id: oid(7), featuredArtistId: oid(ROW), firstName: 'A', surname: 'B', slug: 'a-b' },
        ])
      );

      const found = await FeaturedArtistRepository.findById(hex(ROW));

      expect(rows.findById.mock.calls).toEqual([[hex(ROW)]]);
      expect(found).toEqual(
        rowOf({
          displayName: 'Test',
          artists: [
            {
              id: hex(7),
              displayName: null,
              firstName: 'A',
              surname: 'B',
              slug: 'a-b',
              bioImages: [],
            },
          ],
        })
      );
    });

    it('returns null when not found', async () => {
      rows.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await FeaturedArtistRepository.findById(hex(9))).toBeNull();
    });
  });
});
