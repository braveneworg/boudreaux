/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { FAKE_SESSION, fakeQuery, type FakeModel } from '@/test-utils/fake-data-model';
import {
  ROW,
  fakes,
  hex,
  oid,
  rowOf,
  storedRow,
  useFeaturedFakes,
} from '@/test-utils/featured-artist-rows';

import { FeaturedArtistRepository } from './featured-artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const { featuredArtist: rows, artist: artists } = fakes;
const NOT_FOUND = { name: 'DataError', code: 'NOT_FOUND' };

/** Have the next by-id read of the row answer it stored with `fields`. */
const rowReadsBack = (fields: Record<string, unknown> = {}): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(storedRow(fields));
  rows.findById.mockReturnValueOnce(query);
  return query;
};

/** Have the next count of the model `fake` stands in for answer `count`. */
const stored = (fake: FakeModel, count: number): void => {
  fake.countDocuments.mockReturnValueOnce(fakeQuery(count));
};

describe('FeaturedArtistRepository writes', () => {
  beforeEach(() => {
    useFeaturedFakes();
    rows.create.mockResolvedValue([{ _id: oid(ROW) }]);
    rows.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    artists.updateMany.mockImplementation(() => fakeQuery({ matchedCount: 0 }));
  });

  describe('create', () => {
    it('creates the row in a transaction and returns it with the records it names', async () => {
      rowReadsBack({ displayName: 'Test' });

      const created = await FeaturedArtistRepository.create({ displayName: 'Test' });

      expect(rows.create.mock.calls).toEqual([
        [[{ displayName: 'Test' }], { session: FAKE_SESSION }],
      ]);
      expect(created).toEqual(rowOf({ displayName: 'Test' }));
    });

    it('stores the format and release it connects and points its artists at it', async () => {
      stored(fakes.releaseDigitalFormat, 1);
      stored(fakes.release, 1);
      stored(artists, 2);
      rowReadsBack();
      const pointing = fakeQuery({ matchedCount: 2 });
      artists.updateMany.mockReturnValueOnce(pointing);

      await FeaturedArtistRepository.create({
        artists: { connect: [{ id: hex(7) }, { id: hex(8) }] },
        digitalFormat: { connect: { id: hex(5) } },
        release: { connect: { id: hex(6) } },
      });

      expect(rows.create.mock.calls[0]?.[0]).toEqual([
        { digitalFormatId: hex(5), releaseId: hex(6) },
      ]);
      expect(artists.updateMany.mock.calls).toEqual([
        [{ _id: { $in: [hex(7), hex(8)] } }, { $set: { featuredArtistId: hex(ROW) } }],
      ]);
      expect(pointing.chain).toEqual([['session', FAKE_SESSION]]);
    });

    it('throws NOT_FOUND and creates nothing when a connected artist is not stored', async () => {
      stored(artists, 1);

      await expect(
        FeaturedArtistRepository.create({ artists: { connect: [{ id: hex(7) }, { id: hex(8) }] } })
      ).rejects.toMatchObject(NOT_FOUND);
      expect(rows.create.mock.calls).toEqual([]);
    });
  });

  describe('update', () => {
    it('updates the fields by id and returns the row with the records it names', async () => {
      const updating = fakeQuery({ matchedCount: 1 });
      rows.updateOne.mockReturnValueOnce(updating);
      rowReadsBack({ displayName: 'Updated' });

      const updated = await FeaturedArtistRepository.update(hex(ROW), { displayName: 'Updated' });

      expect(rows.updateOne.mock.calls).toEqual([
        [{ _id: hex(ROW) }, { $set: { displayName: 'Updated' } }],
      ]);
      expect(updating.chain).toEqual([['session', FAKE_SESSION], ['orFail']]);
      expect(updated).toEqual(rowOf({ displayName: 'Updated' }));
    });

    it('replaces the artists: the dropped ones point at no row, the named ones at this one', async () => {
      stored(artists, 1);
      rowReadsBack();

      await FeaturedArtistRepository.update(hex(ROW), { artists: { set: [{ id: hex(7) }] } });

      expect(artists.updateMany.mock.calls).toEqual([
        [
          { featuredArtistId: hex(ROW), _id: { $nin: [hex(7)] } },
          { $set: { featuredArtistId: null } },
        ],
        [{ _id: { $in: [hex(7)] } }, { $set: { featuredArtistId: hex(ROW) } }],
      ]);
    });
  });

  describe('updateCoverArt', () => {
    it('updates only the coverArt field (no relations re-hydrated)', async () => {
      const updating = fakeQuery({ matchedCount: 1 });
      rows.updateOne.mockReturnValueOnce(updating);

      await FeaturedArtistRepository.updateCoverArt(hex(ROW), 'https://cdn/x.webp');

      expect(rows.updateOne.mock.calls).toEqual([
        [{ _id: hex(ROW) }, { $set: { coverArt: 'https://cdn/x.webp' } }],
      ]);
      expect([updating.chain, rows.findById.mock.calls]).toEqual([[['orFail']], []]);
    });
  });

  describe('delete', () => {
    it("reads the row in the delete's transaction, then deletes it by the delete rules", async () => {
      const reading = rowReadsBack({ displayName: 'Gone' });
      rows.find.mockReturnValueOnce(fakeQuery([{ _id: oid(ROW) }]));
      fakes.artistFeaturedArtist.exists.mockReturnValueOnce(fakeQuery(null));
      rows.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      const deleted = await FeaturedArtistRepository.delete(hex(ROW));

      expect(deleted).toEqual(rowOf({ displayName: 'Gone' }));
      expect(reading.chain).toEqual([['session', FAKE_SESSION], ['orFail'], ['lean']]);
      expect(artists.updateMany.mock.calls).toEqual([
        [{ featuredArtistId: { $in: [oid(ROW)] } }, { $set: { featuredArtistId: null } }],
      ]);
      expect(rows.deleteMany.mock.calls).toEqual([[{ _id: { $in: [oid(ROW)] } }]]);
    });
  });
});
