/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ARTIST_ID,
  artists,
  bioImages,
  bioLinks,
  useArtistAdminFakes,
} from '@/test-utils/artist-admin-rows';
import { FAKE_SESSION, fakeQuery } from '@/test-utils/fake-data-model';

import { bioMediaFilter } from './_internal/bio-media-filter';
import { isUnsetOr } from './_internal/filter-kit';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const IMAGE = {
  url: 'https://cdn.example/gen.webp',
  thumbnailUrl: null,
  title: null,
  attribution: null,
  license: null,
  licenseUrl: null,
  sourceUrl: null,
  originalUrl: null,
  width: null,
  height: null,
  isPrimary: true,
  kind: null,
  alt: null,
  hasFace: null,
  faceScore: null,
  sortOrder: 0,
};
const LINK = {
  label: 'Wikipedia',
  url: 'https://en.wikipedia.org/wiki/X',
  kind: 'wikipedia',
  sortOrder: 0,
};
const CONTENT = {
  shortBio: '<p>short</p>',
  bio: '<p>long</p>',
  altBio: '<p>alt</p>',
  genres: 'rock',
  bioModel: 'gemini-2.5-flash',
  images: [IMAGE],
  links: [LINK],
};

/** The custom rows that survive a regeneration, as the reads answer them. */
const survivors = ({ images = [], links = [] }: { images?: string[]; links?: string[] }): void => {
  bioImages.find.mockReturnValueOnce(fakeQuery(images.map((url) => ({ url }))));
  bioLinks.find.mockReturnValueOnce(fakeQuery(links.map((url) => ({ url }))));
};

/** The documents the one insert of `model` stored. */
const inserted = (model: typeof bioImages): unknown => model.insertMany.mock.calls[0]?.[0];

describe('ArtistRepository replaceBioContent', () => {
  beforeEach(() => {
    useArtistAdminFakes();
    bioImages.insertMany.mockResolvedValue([]);
    bioLinks.insertMany.mockResolvedValue([]);
  });

  it('reads the surviving custom rows', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect([bioImages.find.mock.calls[0]?.[1], bioLinks.find.mock.calls]).toEqual([
      { url: 1 },
      [[{ artistId: ARTIST_ID, ...bioMediaFilter.custom }, { url: 1 }]],
    ]);
  });

  it('shields custom AND linked images from re-insertion', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect(bioImages.find.mock.calls[0]?.[0]).toEqual({
      artistId: ARTIST_ID,
      origin: { $in: ['custom', 'linked'] },
    });
  });

  it('deletes only generated and legacy rows', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    const legacy = { artistId: ARTIST_ID, ...bioMediaFilter.generatedOrLegacy };
    expect([bioImages.deleteMany.mock.calls, bioLinks.deleteMany.mock.calls]).toEqual([
      [[legacy]],
      [[legacy]],
    ]);
  });

  it('recreates the incoming rows stamped origin generated and updates the scalars', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect(artists.updateOne.mock.calls).toEqual([
      [
        { _id: ARTIST_ID },
        {
          $set: {
            shortBio: '<p>short</p>',
            bio: '<p>long</p>',
            altBio: '<p>alt</p>',
            bioModel: 'gemini-2.5-flash',
            bioGeneratedAt: expect.any(Date),
          },
        },
      ],
    ]);
    expect([inserted(bioImages), inserted(bioLinks)]).toEqual([
      [{ ...IMAGE, artistId: ARTIST_ID, origin: 'generated' }],
      [{ ...LINK, artistId: ARTIST_ID, origin: 'generated' }],
    ]);
  });

  // Genres are human-owned (ADR-0009): the bios are overwritten, but genres
  // are written only by a conditional write that matches a blank field.
  it('writes genres only through a conditional write that matches a blank field', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect(artists.updateOne.mock.calls[0]?.[1].$set).not.toHaveProperty('genres');
    expect(artists.updateMany.mock.calls).toEqual([
      [{ _id: ARTIST_ID, ...isUnsetOr('genres', '') }, { $set: { genres: 'rock' } }],
    ]);
  });

  it('writes no genres when the run produced none', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, { ...CONTENT, genres: null });

    expect(artists.updateMany).not.toHaveBeenCalled();
  });

  // Display images are chosen by humans and survive regeneration (ADR-0008):
  // the recreated generated rows must never carry a display position, so the
  // AI can suggest (isPrimary) but never choose.
  it('never writes a display position on the recreated generated rows', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    // Safe: insertMany is always called with the array of rows to insert.
    expect((inserted(bioImages) as object[])[0]).not.toHaveProperty('displayOrder');
  });

  it('carries the face signal fields into the recreated generated image rows', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, {
      ...CONTENT,
      images: [{ ...IMAGE, hasFace: true, faceScore: 97.4 }],
    });

    // Safe: insertMany is always called with the array of rows to insert.
    expect((inserted(bioImages) as object[])[0]).toMatchObject({ hasFace: true, faceScore: 97.4 });
  });

  it('does not re-insert a generated image whose url case-insensitively matches a custom survivor', async () => {
    survivors({ images: ['HTTPS://CDN.EXAMPLE/GEN.WEBP'] });

    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect(inserted(bioImages)).toEqual([]);
  });

  it('does not re-insert a generated link whose url case-insensitively matches a custom survivor', async () => {
    survivors({ links: ['HTTPS://EN.WIKIPEDIA.ORG/wiki/X'] });

    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    expect(inserted(bioLinks)).toEqual([]);
  });

  it('drops a case-insensitive duplicate-url generated link so the unique index never trips', async () => {
    await ArtistRepository.replaceBioContent(ARTIST_ID, {
      ...CONTENT,
      links: [
        { label: 'Site', url: 'https://dup.example/x', kind: null, sortOrder: 0 },
        { label: 'Site again', url: 'https://DUP.EXAMPLE/x', kind: null, sortOrder: 1 },
      ],
    });

    expect(inserted(bioLinks)).toEqual([
      {
        label: 'Site',
        url: 'https://dup.example/x',
        kind: null,
        sortOrder: 0,
        artistId: ARTIST_ID,
        origin: 'generated',
      },
    ]);
  });

  it('dedupes per-row: drops a matched link but still inserts a different unmatched link', async () => {
    survivors({ links: ['HTTPS://EN.WIKIPEDIA.ORG/wiki/X'] });
    const official = {
      label: 'Official Site',
      url: 'https://artist.com',
      kind: 'official',
      sortOrder: 1,
    };

    await ArtistRepository.replaceBioContent(ARTIST_ID, { ...CONTENT, links: [LINK, official] });

    expect(inserted(bioLinks)).toEqual([{ ...official, artistId: ARTIST_ID, origin: 'generated' }]);
  });

  // A Mongoose transaction takes no client-side timeout, as Prisma's did:
  // the server's transaction lifetime limit bounds it.
  it('runs every read and write in the one transaction, the bios NOT_FOUND for no artist', async () => {
    const reads = [fakeQuery([]), fakeQuery([])];
    bioImages.find.mockReturnValueOnce(reads[0]);
    bioLinks.find.mockReturnValueOnce(reads[1]);
    const writes = [fakeQuery({}), fakeQuery({}), fakeQuery({ matchedCount: 1 }), fakeQuery({})];
    bioImages.deleteMany.mockReturnValueOnce(writes[0]);
    bioLinks.deleteMany.mockReturnValueOnce(writes[1]);
    artists.updateOne.mockReturnValueOnce(writes[2]);
    artists.updateMany.mockReturnValueOnce(writes[3]);

    await ArtistRepository.replaceBioContent(ARTIST_ID, CONTENT);

    const inSession = ['session', FAKE_SESSION];
    expect({
      chains: [...reads, ...writes].map(({ chain }) => chain),
      inserts: [bioImages.insertMany.mock.calls[0]?.[1], bioLinks.insertMany.mock.calls[0]?.[1]],
    }).toEqual({
      chains: [
        [inSession, ['lean']],
        [inSession, ['lean']],
        [inSession],
        [inSession],
        [inSession, ['orFail']],
        [inSession],
      ],
      inserts: [{ session: FAKE_SESSION }, { session: FAKE_SESSION }],
    });
  });
});
