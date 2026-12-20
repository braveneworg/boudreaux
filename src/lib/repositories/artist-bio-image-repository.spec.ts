/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  URL,
  highestSortOrder,
  imageRow,
  images,
  storedImage,
  useBioImageFakes,
} from '@/test-utils/bio-image-rows';

import { ArtistBioImageRepository } from './artist-bio-image-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

/** The one document the last create was given. */
const created = (): Record<string, unknown> => images.create.mock.calls[0]?.[0];

const createAnswers = (fields: Record<string, unknown> = {}): void => {
  images.create.mockResolvedValueOnce({ toObject: () => storedImage(fields) });
};

describe('ArtistBioImageRepository creates', () => {
  beforeEach(useBioImageFakes);

  describe('create', () => {
    it('appends a new bio image row after the current max sortOrder', async () => {
      const highest = highestSortOrder(4);
      createAnswers({ sortOrder: 5, origin: 'custom' });

      const row = await ArtistBioImageRepository.create({ artistId: ARTIST_ID, url: URL });

      expect(images.findOne.mock.calls).toEqual([
        [{ artistId: ARTIST_ID }, { _id: 1, sortOrder: 1 }],
      ]);
      expect(highest.chain).toEqual([['sort', { sortOrder: -1 }], ['lean']]);
      expect(created()).toEqual(
        expect.objectContaining({ artistId: ARTIST_ID, url: URL, sortOrder: 5 })
      );
      expect(row).toEqual(imageRow({ sortOrder: 5, origin: 'custom' }));
    });

    it('starts sortOrder at 0 when the artist has no bio images yet', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({ artistId: ARTIST_ID, url: URL });

      expect(created()).toEqual(expect.objectContaining({ sortOrder: 0 }));
    });

    it('forwards isPrimary true when supplied', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({ artistId: ARTIST_ID, url: URL, isPrimary: true });

      expect(created()).toEqual(expect.objectContaining({ isPrimary: true }));
    });

    it('forwards a supplied optional field to create', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({
        artistId: ARTIST_ID,
        url: URL,
        thumbnailUrl: 'https://cdn.example/t.webp',
      });

      expect(created()).toEqual(
        expect.objectContaining({ thumbnailUrl: 'https://cdn.example/t.webp' })
      );
    });

    it('forwards a supplied licenseUrl to create', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({
        artistId: ARTIST_ID,
        url: URL,
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      });

      expect(created()).toEqual(
        expect.objectContaining({ licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' })
      );
    });

    it('creates a row with an undefined licenseUrl when the custom upload omits it', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({ artistId: ARTIST_ID, url: URL });

      expect(created().licenseUrl).toBeUndefined();
    });

    it('stamps origin custom on the created row (manual-upload path)', async () => {
      createAnswers();

      await ArtistBioImageRepository.create({ artistId: ARTIST_ID, url: URL });

      expect(created()).toEqual(expect.objectContaining({ origin: 'custom' }));
    });
  });

  describe('createMany', () => {
    it('inserts the rows after the current max sortOrder, in order', async () => {
      highestSortOrder(4);
      images.insertMany.mockResolvedValueOnce([{}, {}]);

      const count = await ArtistBioImageRepository.createMany([
        {
          artistId: ARTIST_ID,
          url: 'https://cdn/1',
          origin: 'linked',
          hasFace: true,
          faceScore: 91,
        },
        { artistId: ARTIST_ID, url: 'https://cdn/2', origin: 'linked' },
      ]);

      expect(count).toBe(2);
      expect(images.insertMany.mock.calls).toEqual([
        [
          [
            expect.objectContaining({
              artistId: ARTIST_ID,
              url: 'https://cdn/1',
              origin: 'linked',
              hasFace: true,
              faceScore: 91,
              isPrimary: false,
              sortOrder: 5,
            }),
            expect.objectContaining({ url: 'https://cdn/2', sortOrder: 6 }),
          ],
        ],
      ]);
    });

    it('stamps each row with its content and perceptual hashes', async () => {
      images.insertMany.mockResolvedValueOnce([{}, {}]);

      await ArtistBioImageRepository.createMany([
        {
          artistId: ARTIST_ID,
          url: 'https://cdn/1',
          origin: 'linked',
          contentHash: 'sha-1',
          perceptualHash: '00000000000000ff',
        },
        { artistId: ARTIST_ID, url: 'https://cdn/2', origin: 'linked' },
      ]);

      const [documents] = images.insertMany.mock.calls[0] ?? [];
      expect(
        documents.map(({ contentHash, perceptualHash }: Record<string, unknown>) => ({
          contentHash,
          perceptualHash,
        }))
      ).toEqual([
        { contentHash: 'sha-1', perceptualHash: '00000000000000ff' },
        { contentHash: null, perceptualHash: null },
      ]);
    });

    it('returns 0 without touching the database for an empty batch', async () => {
      const count = await ArtistBioImageRepository.createMany([]);

      expect([count, images.findOne.mock.calls, images.insertMany.mock.calls]).toEqual([0, [], []]);
    });
  });
});
