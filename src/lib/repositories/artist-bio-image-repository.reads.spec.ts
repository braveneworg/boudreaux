/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST,
  ARTIST_ID,
  AT,
  IMAGE,
  IMAGE_ID,
  URL,
  artists,
  imageRow,
  images,
  storedImage,
  useBioImageFakes,
} from '@/test-utils/bio-image-rows';
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';

import { bioImageFilter } from './_internal/bio-media-filter';
import { ArtistBioImageRepository } from './artist-bio-image-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

/** Have the next image read answer these documents, and return its query. */
const imagesRead = (...stored: Array<Record<string, unknown>>): ReturnType<typeof fakeQuery> => {
  const query = fakeQuery(stored);
  images.find.mockReturnValueOnce(query);
  return query;
};

describe('ArtistBioImageRepository reads', () => {
  beforeEach(useBioImageFakes);

  describe('countChosen', () => {
    it('counts the artist rows matching the chosen filter (the publish gate)', async () => {
      images.countDocuments.mockReturnValueOnce(fakeQuery(2));

      const count = await ArtistBioImageRepository.countChosen(ARTIST_ID);

      expect(count).toBe(2);
      expect(images.countDocuments.mock.calls).toEqual([
        [{ artistId: ARTIST_ID, ...bioImageFilter.chosen }],
      ]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      images.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(ArtistBioImageRepository.countChosen(ARTIST_ID)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('findDisplayState', () => {
    it('reads the row’s position and its artist’s publish state', async () => {
      images.findById.mockReturnValueOnce(
        fakeQuery({ _id: IMAGE, artistId: ARTIST, displayOrder: 1 })
      );
      artists.findById.mockReturnValueOnce(fakeQuery({ _id: ARTIST, publishedOn: AT }));

      const state = await ArtistBioImageRepository.findDisplayState(IMAGE_ID);

      expect(images.findById.mock.calls).toEqual([
        [IMAGE_ID, { _id: 1, artistId: 1, displayOrder: 1 }],
      ]);
      expect(artists.findById.mock.calls).toEqual([[ARTIST_ID, { _id: 1, publishedOn: 1 }]]);
      expect(state).toEqual({ artistId: ARTIST_ID, displayOrder: 1, artist: { publishedOn: AT } });
    });

    it('returns null for an unknown row', async () => {
      images.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await ArtistBioImageRepository.findDisplayState('missing')).toBeNull();
    });
  });

  describe('findForRehost', () => {
    it('selects the rehost projection filtered by artistId', async () => {
      imagesRead(storedImage({ thumbnailUrl: 'https://cdn/t' }));

      const rows = await ArtistBioImageRepository.findForRehost(ARTIST_ID);

      expect(images.find.mock.calls).toEqual([
        [{ artistId: ARTIST_ID }, { _id: 1, url: 1, thumbnailUrl: 1, originalUrl: 1 }],
      ]);
      expect(rows).toEqual([
        { id: IMAGE_ID, url: URL, thumbnailUrl: 'https://cdn/t', originalUrl: null },
      ]);
    });
  });

  describe('findCustomUrls', () => {
    it('queries custom-origin rows for the artist, ordered by sortOrder, url-only', async () => {
      const query = imagesRead();

      await ArtistBioImageRepository.findCustomUrls(ARTIST_ID);

      expect(images.find.mock.calls).toEqual([
        [
          { artistId: ARTIST_ID, origin: 'custom' },
          { _id: 1, url: 1 },
        ],
      ]);
      expect(query.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
    });

    it('maps the rows to their url strings', async () => {
      imagesRead(storedImage({ url: 'https://cdn/a' }), storedImage({ url: 'https://cdn/b' }));

      expect(await ArtistBioImageRepository.findCustomUrls(ARTIST_ID)).toEqual([
        'https://cdn/a',
        'https://cdn/b',
      ]);
    });
  });

  describe('findManyByArtist', () => {
    it('lists the artist rows in pool (sortOrder) order', async () => {
      const query = imagesRead(storedImage({ alt: 'Live' }));

      const rows = await ArtistBioImageRepository.findManyByArtist(ARTIST_ID);

      expect([images.find.mock.calls, query.chain]).toEqual([
        [[{ artistId: ARTIST_ID }]],
        [['sort', { sortOrder: 1 }], ['lean']],
      ]);
      expect(rows).toEqual([imageRow({ alt: 'Live' })]);
    });
  });

  describe('findManyByIds', () => {
    it('selects the eligibility projection scoped to the artist', async () => {
      imagesRead(storedImage({ alt: 'Live', origin: 'linked' }));

      const rows = await ArtistBioImageRepository.findManyByIds(ARTIST_ID, [IMAGE_ID]);

      expect(images.find.mock.calls).toEqual([
        [
          { artistId: ARTIST_ID, _id: { $in: [IMAGE_ID] } },
          { _id: 1, alt: 1, origin: 1 },
        ],
      ]);
      expect(rows).toEqual([{ id: IMAGE_ID, alt: 'Live', origin: 'linked' }]);
    });

    it('short-circuits to an empty list without querying when no ids are given', async () => {
      const rows = await ArtistBioImageRepository.findManyByIds(ARTIST_ID, []);

      expect([rows, images.find.mock.calls]).toEqual([[], []]);
    });
  });

  describe('findExistingUrls', () => {
    it('returns the set of stored and original URLs for the artist', async () => {
      imagesRead(
        storedImage({ url: 'https://cdn/a', originalUrl: 'https://src/a' }),
        storedImage({ url: 'https://cdn/b', originalUrl: null })
      );

      const urls = await ArtistBioImageRepository.findExistingUrls(ARTIST_ID);

      expect(images.find.mock.calls).toEqual([
        [{ artistId: ARTIST_ID }, { _id: 1, url: 1, originalUrl: 1 }],
      ]);
      expect([...urls].sort()).toEqual(['https://cdn/a', 'https://cdn/b', 'https://src/a']);
    });
  });

  describe('findFingerprints', () => {
    const FINGERPRINT_PROJECTION = { _id: 1, url: 1, contentHash: 1, perceptualHash: 1 };

    it('returns the url and hashes of every pool row that carries a hash', async () => {
      imagesRead(
        storedImage({ url: 'https://cdn/a', contentHash: 'sha-a', perceptualHash: '0a' }),
        storedImage({ url: 'https://cdn/b', contentHash: null, perceptualHash: '0b' }),
        storedImage({ url: 'https://cdn/legacy', contentHash: null, perceptualHash: null })
      );

      const fingerprints = await ArtistBioImageRepository.findFingerprints(ARTIST_ID);

      expect(images.find.mock.calls).toEqual([[{ artistId: ARTIST_ID }, FINGERPRINT_PROJECTION]]);
      expect(fingerprints).toEqual([
        { url: 'https://cdn/a', contentHash: 'sha-a', perceptualHash: '0a' },
        { url: 'https://cdn/b', contentHash: null, perceptualHash: '0b' },
      ]);
    });

    it('reads a hash field missing from a legacy document as null', async () => {
      imagesRead(storedImage({ url: 'https://cdn/a', contentHash: 'sha-a' }));

      expect(await ArtistBioImageRepository.findFingerprints(ARTIST_ID)).toEqual([
        { url: 'https://cdn/a', contentHash: 'sha-a', perceptualHash: null },
      ]);
    });

    it('limits the rows to the given origins', async () => {
      imagesRead();

      await ArtistBioImageRepository.findFingerprints(ARTIST_ID, ['custom', 'linked']);

      expect(images.find.mock.calls).toEqual([
        [{ artistId: ARTIST_ID, origin: { $in: ['custom', 'linked'] } }, FINGERPRINT_PROJECTION],
      ]);
    });
  });
});
