/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTIST_ID, IMAGE_ID, URL, images, useBioImageFakes } from '@/test-utils/bio-image-rows';
import { FAKE_SESSION, fakeQuery } from '@/test-utils/fake-data-model';

import { ArtistBioImageRepository } from './artist-bio-image-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

// Edits to rows already in the pool: a delete, the single-field updates,
// and the human's choice of display images.

describe('ArtistBioImageRepository edits', () => {
  beforeEach(useBioImageFakes);

  describe('delete', () => {
    it('deletes the image row and returns its urls for cleanup', async () => {
      const deleting = fakeQuery({ _id: IMAGE_ID, url: URL, thumbnailUrl: null });
      images.findOneAndDelete.mockReturnValueOnce(deleting);

      const removed = await ArtistBioImageRepository.delete(IMAGE_ID);

      expect(images.findOneAndDelete.mock.calls).toEqual([
        [{ _id: IMAGE_ID }, { projection: { _id: 1, url: 1, thumbnailUrl: 1 } }],
      ]);
      expect(deleting.chain).toEqual([['orFail'], ['lean']]);
      expect(removed).toEqual({ url: URL, thumbnailUrl: null });
    });

    it('includes thumbnailUrl in the return contract', async () => {
      images.findOneAndDelete.mockReturnValueOnce(
        fakeQuery({ _id: IMAGE_ID, url: URL, thumbnailUrl: 'https://cdn.example/t.webp' })
      );

      const removed = await ArtistBioImageRepository.delete(IMAGE_ID);

      expect(removed.thumbnailUrl).toBe('https://cdn.example/t.webp');
    });
  });

  describe.each([
    [
      'updateUrl',
      () => ArtistBioImageRepository.updateUrl(IMAGE_ID, 'https://cdn.example/full.webp'),
      { url: 'https://cdn.example/full.webp' },
    ],
    [
      'updateAttribution',
      () => ArtistBioImageRepository.updateAttribution(IMAGE_ID, 'Photo by A'),
      { attribution: 'Photo by A' },
    ],
    [
      'updateAttribution, clearing it',
      () => ArtistBioImageRepository.updateAttribution(IMAGE_ID, null),
      { attribution: null },
    ],
    [
      'updateAlt',
      () => ArtistBioImageRepository.updateAlt(IMAGE_ID, 'On stage'),
      { alt: 'On stage' },
    ],
    [
      'updateAlt, clearing it',
      () => ArtistBioImageRepository.updateAlt(IMAGE_ID, null),
      { alt: null },
    ],
  ])('%s', (_name, update, fields) => {
    it('sets the one field by id, NOT_FOUND when no row has the id', async () => {
      const updating = fakeQuery({ matchedCount: 1 });
      images.updateOne.mockReturnValueOnce(updating);

      await update();

      expect(images.updateOne.mock.calls).toEqual([[{ _id: IMAGE_ID }, { $set: fields }]]);
      expect(updating.chain).toEqual([['orFail']]);
    });
  });

  describe('setDisplayOrder', () => {
    beforeEach(() => {
      images.updateMany.mockImplementation(() => fakeQuery({ matchedCount: 0 }));
      images.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    });

    it('clears every position for the artist before writing the new ones', async () => {
      await ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, ['img-b', 'img-a']);

      expect(images.updateMany.mock.calls).toEqual([
        [{ artistId: ARTIST_ID }, { $set: { displayOrder: null } }],
      ]);
      expect(images.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        images.updateOne.mock.invocationCallOrder[0] ?? 0
      );
    });

    it('writes contiguous positions in the given order, scoped to the artist', async () => {
      await ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, ['img-b', 'img-a']);

      expect(images.updateOne.mock.calls).toEqual([
        [{ _id: 'img-b', artistId: ARTIST_ID }, { $set: { displayOrder: 0, origin: 'custom' } }],
        [{ _id: 'img-a', artistId: ARTIST_ID }, { $set: { displayOrder: 1, origin: 'custom' } }],
      ]);
    });

    it('promotes every chosen row to custom so regeneration keeps it', async () => {
      await ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, ['img-a']);

      expect(images.updateOne.mock.calls[0]?.[1].$set.origin).toBe('custom');
    });

    it('only clears when given an empty list', async () => {
      await ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, []);

      expect([images.updateMany.mock.calls.length, images.updateOne.mock.calls]).toEqual([1, []]);
    });

    it('runs the clear and the writes inside one transaction, failing when a row is not the artist’s', async () => {
      const clearing = fakeQuery({ matchedCount: 0 });
      const writing = fakeQuery({ matchedCount: 1 });
      images.updateMany.mockReturnValueOnce(clearing);
      images.updateOne.mockReturnValueOnce(writing);

      await ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, ['img-a']);

      expect([clearing.chain, writing.chain]).toEqual([
        [['session', FAKE_SESSION]],
        [['session', FAKE_SESSION], ['orFail']],
      ]);
    });

    it('translates a transaction failure into a DataError', async () => {
      images.updateMany.mockReturnValueOnce(fakeQuery(undefined, new Error('boom')));

      await expect(
        ArtistBioImageRepository.setDisplayOrder(ARTIST_ID, ['img-a'])
      ).rejects.toMatchObject({ name: 'DataError' });
    });
  });
});
