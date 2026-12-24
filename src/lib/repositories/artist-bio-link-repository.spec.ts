/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  LINK_ID,
  URL,
  createAnswers,
  highestSortOrder,
  linkRow,
  links,
  storedLink,
} from '@/test-utils/bio-link-rows';
import { fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { ArtistBioLinkRepository } from './artist-bio-link-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

describe('ArtistBioLinkRepository', () => {
  beforeEach(() => useFakeModels({ artistBioLink: links }));

  describe('create', () => {
    it('appends a new bio link row after the current max sortOrder', async () => {
      const highest = highestSortOrder(4);
      createAnswers({ sortOrder: 5, origin: 'custom' });

      const created = await ArtistBioLinkRepository.create({
        artistId: ARTIST_ID,
        label: 'Official site',
        url: URL,
      });

      expect(links.findOne.mock.calls).toEqual([
        [{ artistId: ARTIST_ID }, { _id: 1, sortOrder: 1 }],
      ]);
      expect(highest.chain).toEqual([['sort', { sortOrder: -1 }], ['lean']]);
      expect(links.create.mock.calls).toEqual([
        [
          expect.objectContaining({
            artistId: ARTIST_ID,
            label: 'Official site',
            url: URL,
            sortOrder: 5,
          }),
        ],
      ]);
      expect(created).toEqual(linkRow({ sortOrder: 5, origin: 'custom' }));
    });

    it('starts sortOrder at 0 when the artist has no bio links yet', async () => {
      highestSortOrder(null);
      createAnswers({});

      await ArtistBioLinkRepository.create({ artistId: ARTIST_ID, label: 'Site', url: URL });

      expect(links.create.mock.calls).toEqual([[expect.objectContaining({ sortOrder: 0 })]]);
    });

    it('forwards a supplied kind to create', async () => {
      highestSortOrder(null);
      createAnswers({ kind: 'wikipedia' });

      await ArtistBioLinkRepository.create({
        artistId: ARTIST_ID,
        label: 'Wiki',
        url: 'https://en.wikipedia.org/wiki/X',
        kind: 'wikipedia',
      });

      expect(links.create.mock.calls).toEqual([[expect.objectContaining({ kind: 'wikipedia' })]]);
    });

    it('stamps origin custom on the created row (admin-authored path)', async () => {
      highestSortOrder(null);
      createAnswers({ origin: 'custom' });

      await ArtistBioLinkRepository.create({ artistId: ARTIST_ID, label: 'Site', url: URL });

      expect(links.create.mock.calls).toEqual([[expect.objectContaining({ origin: 'custom' })]]);
    });
  });

  describe('removeReference', () => {
    // Each write names the role it depends on, so no read can go stale before it.
    const CLEARS_FLAG = [[{ _id: LINK_ID, imageSource: true }, { $set: { reference: false } }]];
    const DELETES_ROW = [[{ _id: LINK_ID, imageSource: { $ne: true } }]];

    it('deletes a row that plays no image-source role', async () => {
      links.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));
      links.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await ArtistBioLinkRepository.removeReference(LINK_ID);

      expect([links.updateOne.mock.calls, links.deleteOne.mock.calls]).toEqual([
        CLEARS_FLAG,
        DELETES_ROW,
      ]);
    });

    it('only clears the reference flag on a row that is also an image source', async () => {
      links.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await ArtistBioLinkRepository.removeReference(LINK_ID);

      expect([links.updateOne.mock.calls, links.deleteOne.mock.calls]).toEqual([CLEARS_FLAG, []]);
    });

    it('is a no-op for an unknown id', async () => {
      links.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 0 }));
      links.deleteOne.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));

      await expect(ArtistBioLinkRepository.removeReference(LINK_ID)).resolves.toBeUndefined();
    });

    it('reads nothing first', async () => {
      links.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount: 1 }));

      await ArtistBioLinkRepository.removeReference(LINK_ID);

      expect(links.findById.mock.calls).toEqual([]);
    });
  });

  describe('restoreReference', () => {
    it('grants the reference role back to an image-only row and returns it', async () => {
      const query = fakeQuery(storedLink({ reference: true, imageSource: true }));
      links.findOneAndUpdate.mockReturnValueOnce(query);

      const row = await ArtistBioLinkRepository.restoreReference(LINK_ID);

      expect(links.findOneAndUpdate.mock.calls).toEqual([
        [{ _id: LINK_ID }, { $set: { reference: true } }, { returnDocument: 'after' }],
      ]);
      expect(query.chain).toEqual([['orFail'], ['lean']]);
      expect(row).toEqual(linkRow({ reference: true, imageSource: true }));
    });
  });

  describe('findByUrl', () => {
    it('returns the matching row for the artist and URL', async () => {
      links.findOne.mockReturnValueOnce(fakeQuery(storedLink()));

      const found = await ArtistBioLinkRepository.findByUrl(ARTIST_ID, URL);

      expect(links.findOne.mock.calls).toEqual([[{ artistId: ARTIST_ID, url: URL }]]);
      expect(found).toEqual(linkRow());
    });

    it('returns null when no row matches', async () => {
      links.findOne.mockReturnValueOnce(fakeQuery(null));

      const found = await ArtistBioLinkRepository.findByUrl(ARTIST_ID, 'https://none.example');

      expect(found).toBeNull();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      links.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(ArtistBioLinkRepository.findByUrl(ARTIST_ID, URL)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });
});
