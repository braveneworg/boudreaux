/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { ArtistCreditRepository } from './artist-credit-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const NOW = new Date('2026-09-26T12:00:00.000Z');
const oid = (n: number): Types.ObjectId => new Types.ObjectId(n.toString(16).padStart(24, '0'));
const hex = (n: number): string => oid(n).toHexString();
const ARTIST = 1;
const RELEASE = 2;

const NAME_PROJECTION = {
  _id: 1,
  slug: 1,
  displayName: 1,
  firstName: 1,
  middleName: 1,
  surname: 1,
  title: 1,
  suffix: 1,
};

const storedArtist = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  _id: oid(ARTIST),
  slug: 'mc-example',
  displayName: 'MC Example',
  firstName: 'MC',
  surname: 'Example',
  ...fields,
});

const artists = fakeModel();
const bioImages = fakeModel();
const credits = fakeModel();

describe('ArtistCreditRepository', () => {
  beforeEach(() => {
    useFakeModels({ artist: artists, artistBioImage: bioImages, artistRelease: credits });
    artists.find.mockImplementation(() => fakeQuery([]));
    bioImages.find.mockImplementation(() => fakeQuery([]));
    credits.distinct.mockImplementation(() => fakeQuery([oid(ARTIST)]));
  });

  describe('findAwaitingConfirmation', () => {
    it('reads the artists credited on the release that only lack publishedOn', async () => {
      await ArtistCreditRepository.findAwaitingConfirmation(hex(RELEASE));

      expect(credits.distinct.mock.calls).toEqual([['artistId', { releaseId: hex(RELEASE) }]]);
      expect(artists.find.mock.calls).toEqual([
        [
          { _id: { $in: [hex(ARTIST)] }, publishedOn: null, deletedOn: null },
          { ...NAME_PROJECTION, bio: 1, shortBio: 1, altBio: 1, bioGeneratedAt: 1 },
        ],
      ]);
    });

    it('describes what goes live and keeps the bio text out of the result', async () => {
      artists.find.mockReturnValueOnce(
        fakeQuery([storedArtist({ bio: 'A long generated bio.', bioGeneratedAt: NOW })])
      );
      const images = fakeQuery([
        // Chosen (ADR-0019 counts chosen images only).
        { _id: oid(9), artistId: oid(ARTIST), isPrimary: false, displayOrder: 0, alt: 'On stage' },
      ]);
      bioImages.find.mockReturnValueOnce(images);

      const found = await ArtistCreditRepository.findAwaitingConfirmation(hex(RELEASE));

      expect(found).toEqual([
        {
          id: hex(ARTIST),
          slug: 'mc-example',
          name: 'MC Example',
          bioState: 'generated',
          bioGeneratedAt: NOW,
          displayImageCount: 1,
        },
      ]);
      expect(bioImages.find.mock.calls).toEqual([
        [
          { artistId: { $in: [hex(ARTIST)] } },
          { _id: 1, artistId: 1, isPrimary: 1, displayOrder: 1, alt: 1 },
        ],
      ]);
      expect(images.chain).toEqual([['sort', { sortOrder: 1 }], ['session', null], ['lean']]);
    });

    it('orders the credits by displayed name', async () => {
      artists.find.mockReturnValueOnce(
        fakeQuery([
          storedArtist({ _id: oid(26), displayName: 'Zed' }),
          storedArtist({ _id: oid(1), displayName: 'abel' }),
        ])
      );

      const found = await ArtistCreditRepository.findAwaitingConfirmation(hex(RELEASE));

      expect(found.map(({ id }) => id)).toEqual([hex(1), hex(26)]);
    });
  });

  describe('findAwaitingConfirmationAmong', () => {
    it('reads the given artists that only lack publishedOn', async () => {
      await ArtistCreditRepository.findAwaitingConfirmationAmong([hex(1), hex(2)]);

      expect(artists.find.mock.calls[0]?.[0]).toEqual({
        _id: { $in: [hex(1), hex(2)] },
        publishedOn: null,
        deletedOn: null,
      });
    });

    it('describes what goes live for each', async () => {
      artists.find.mockReturnValueOnce(fakeQuery([storedArtist()]));

      const found = await ArtistCreditRepository.findAwaitingConfirmationAmong([hex(ARTIST)]);

      expect(found).toEqual([
        {
          id: hex(ARTIST),
          slug: 'mc-example',
          name: 'MC Example',
          bioState: 'none',
          bioGeneratedAt: null,
          displayImageCount: 0,
        },
      ]);
    });

    it('reads nothing when no artist is given', async () => {
      const found = await ArtistCreditRepository.findAwaitingConfirmationAmong([]);

      expect({ found, calls: artists.find.mock.calls }).toEqual({ found: [], calls: [] });
    });
  });

  describe('findThatStayHiddenAmong', () => {
    it('reads the given artists that are deleted', async () => {
      await ArtistCreditRepository.findThatStayHiddenAmong([hex(ARTIST)]);

      expect(artists.find.mock.calls[0]?.[0]).toEqual({
        _id: { $in: [hex(ARTIST)] },
        deletedOn: { $ne: null },
      });
    });

    it('reads nothing when no artist is given', async () => {
      const found = await ArtistCreditRepository.findThatStayHiddenAmong([]);

      expect({ found, calls: artists.find.mock.calls }).toEqual({ found: [], calls: [] });
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      artists.find.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(
        ArtistCreditRepository.findThatStayHiddenAmong([hex(ARTIST)])
      ).rejects.toMatchObject({ name: 'DataError', code: 'UNAVAILABLE' });
    });
  });

  describe('findThatStayHidden', () => {
    it('reads the credited artists that are deleted', async () => {
      await ArtistCreditRepository.findThatStayHidden(hex(RELEASE));

      expect(credits.distinct.mock.calls).toEqual([['artistId', { releaseId: hex(RELEASE) }]]);
      expect(artists.find.mock.calls).toEqual([
        [
          { _id: { $in: [hex(ARTIST)] }, deletedOn: { $ne: null } },
          { ...NAME_PROJECTION, deletedOn: 1 },
        ],
      ]);
    });

    it('describes each credit with the reason it stays hidden', async () => {
      artists.find.mockReturnValueOnce(fakeQuery([storedArtist({ deletedOn: NOW })]));

      const found = await ArtistCreditRepository.findThatStayHidden(hex(RELEASE));

      expect(found).toEqual([
        { id: hex(ARTIST), slug: 'mc-example', name: 'MC Example', reason: 'deleted' },
      ]);
    });
  });

  describe('creditOnRelease', () => {
    const credit = { artistId: hex(ARTIST), releaseId: hex(RELEASE) };

    it('appends the artist after the credits the release already has', async () => {
      credits.exists.mockReturnValueOnce(fakeQuery(null));
      credits.countDocuments.mockReturnValueOnce(fakeQuery(2));

      await ArtistCreditRepository.creditOnRelease(credit);

      expect(credits.countDocuments.mock.calls).toEqual([[{ releaseId: hex(RELEASE) }]]);
      expect(credits.create.mock.calls).toEqual([[{ ...credit, position: 2 }]]);
    });

    it('is a no-op when the artist is already credited', async () => {
      credits.exists.mockReturnValueOnce(fakeQuery({ _id: oid(7) }));

      await ArtistCreditRepository.creditOnRelease(credit);

      expect(credits.exists.mock.calls).toEqual([[credit]]);
      expect([credits.countDocuments.mock.calls, credits.create.mock.calls]).toEqual([[], []]);
    });
  });
});
