/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTIST_OWN_PAGE_FIELDS, ARTIST_PRIVATE_FIELDS } from '@/lib/types/domain/artist';
import {
  answers,
  artists,
  bioImages,
  credits,
  formats,
  releaseUrls,
  urls,
  idOf,
  members,
  oid,
  releases,
  tracks,
  usePublicArtistFakes,
} from '@/test-utils/artist-public-rows';
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';

import { bioImageFilter } from './_internal/bio-media-filter';
import { creditSort } from './_internal/credit-order';
import { playableFormatFilter } from './_internal/playable-formats';
import { publicArtist } from './_internal/visibility';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const ARTIST = oid(1);
const BAND = oid(2);
const OWN_RELEASE = oid(10);
const BAND_RELEASE = oid(11);
const FORMAT = oid(20);

/** The page artist is found, belongs to one band, and each holds one release. */
const seedGraph = (): void => {
  artists.findOne.mockReturnValueOnce(
    fakeQuery({ _id: ARTIST, slug: 'ceschi', bio: '<p>bio</p>' })
  );
  answers(members, [{ _id: oid(3), artistId: BAND, memberId: ARTIST }]);
  answers(artists, [{ _id: BAND, slug: 'band' }], [{ _id: ARTIST }, { _id: BAND }]);
  answers(credits, [
    { _id: oid(4), artistId: ARTIST, releaseId: OWN_RELEASE, position: 0 },
    { _id: oid(5), artistId: BAND, releaseId: BAND_RELEASE, position: 0 },
  ]);
  answers(releases, [{ _id: OWN_RELEASE }, { _id: BAND_RELEASE }]);
};

/** The projection each artist read was given, page artist first. */
const artistProjections = (): string[][] => [
  Object.keys(artists.findOne.mock.calls[0]?.[1] ?? {}),
  ...artists.find.mock.calls.map(([, projection]) => Object.keys(projection ?? {})),
];

describe('ArtistRepository.findPublishedBySlugWithReleases', () => {
  beforeEach(() => {
    usePublicArtistFakes();
  });

  it('finds only a public artist by its slug, and reads nothing else when there is none', async () => {
    expect(await ArtistRepository.findPublishedBySlugWithReleases('ceschi')).toBeNull();
    expect([artists.findOne.mock.calls[0]?.[0], members.find.mock.calls.length]).toEqual([
      { slug: 'ceschi', ...publicArtist.filter },
      0,
    ]);
  });

  // Only the rows display-image resolution can return, in pool order. No
  // cap: Mongo sorts nulls first, so a limit would return unchosen rows (ADR-0008).
  it('reads the page-candidate bio images in pool order, uncapped, with the page fields', async () => {
    seedGraph();
    const read = fakeQuery([]);
    bioImages.find.mockReturnValueOnce(read);

    await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect([bioImages.find.mock.calls[0], read.chain]).toEqual([
      [
        { artistId: idOf(1), ...bioImageFilter.pageCandidate },
        Object.fromEntries(
          ['_id', 'url', 'thumbnailUrl', 'alt', 'title', 'attribution', 'license', 'sourceUrl']
            .concat(['width', 'height', 'isPrimary', 'displayOrder'])
            .map((field) => [field, 1])
        ),
      ],
      [['sort', { sortOrder: 1, _id: 1 }], ['lean']],
    ]);
  });

  it("loads the band's releases with the same graph as the artist's own", async () => {
    seedGraph();

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect({
      credits: credits.find.mock.calls[0]?.[0],
      own: page?.releases.map(({ release }) => release.id),
      band: page?.memberOf.map(({ artist }) => [
        artist.id,
        artist.releases.map(({ release }) => release.id),
      ]),
    }).toEqual({
      credits: { artistId: { $in: [idOf(1), idOf(2)] } },
      own: [idOf(10)],
      band: [[idOf(2), [idOf(11)]]],
    });
  });

  it.each(ARTIST_PRIVATE_FIELDS)('reads %s at no artist level', async (field) => {
    seedGraph();

    await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect(artistProjections().filter((fields) => fields.includes(field))).toEqual([]);
  });

  // Nothing gates a nested artist on publication, so a draft artist credited
  // on a release, or a band, must not carry its bio.
  it.each(ARTIST_OWN_PAGE_FIELDS)('reads %s on the page artist only', async (field) => {
    seedGraph();

    await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect(artistProjections().map((fields) => fields.includes(field))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('reads each release credit in credit order', async () => {
    seedGraph();
    const read = fakeQuery([]);
    credits.find.mockReturnValueOnce(read);

    await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect([credits.find.mock.calls[1]?.[0], read.chain]).toEqual([
      { releaseId: { $in: [idOf(10), idOf(11)] } },
      [['sort', creditSort], ['session', null], ['lean']],
    ]);
  });

  // The page reads only track 1 of each release; the listening modal loads the rest.
  it("reads only the playable format, and only each format's first track", async () => {
    seedGraph();
    formats.find.mockReturnValueOnce(fakeQuery([{ _id: FORMAT, releaseId: OWN_RELEASE }]));
    tracks.aggregate.mockReturnValueOnce(
      fakeQuery([{ first: { _id: oid(30), formatId: FORMAT, trackNumber: 1 } }])
    );

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect({
      formats: formats.find.mock.calls[0]?.[0],
      pipeline: tracks.aggregate.mock.calls[0]?.[0],
      files: page?.releases[0]?.release.digitalFormats.map(({ files }) =>
        files.map(({ id }) => id)
      ),
    }).toEqual({
      formats: { releaseId: { $in: [idOf(10), idOf(11)] }, ...playableFormatFilter },
      pipeline: [
        { $match: { formatId: { $in: [FORMAT] } } },
        { $sort: { formatId: 1, trackNumber: 1, _id: 1 } },
        { $group: { _id: '$formatId', first: { $first: '$$ROOT' } } },
      ],
      files: [[idOf(30)]],
    });
  });

  // A dangling relation does not fail the read; a public page shows what is stored.
  it('leaves out a band, a release, a credit or a link whose record is not stored', async () => {
    artists.findOne.mockReturnValueOnce(fakeQuery({ _id: ARTIST, slug: 'ceschi' }));
    answers(members, [{ _id: oid(3), artistId: BAND, memberId: ARTIST }]);
    answers(credits, [
      { _id: oid(4), artistId: ARTIST, releaseId: OWN_RELEASE, position: 0 },
      { _id: oid(5), artistId: ARTIST, releaseId: BAND_RELEASE, position: 1 },
    ]);
    answers(releases, [{ _id: OWN_RELEASE }]);
    answers(credits, [{ _id: oid(6), artistId: oid(7), releaseId: OWN_RELEASE, position: 0 }]);
    answers(releaseUrls, [{ _id: oid(8), releaseId: OWN_RELEASE, urlId: oid(9) }]);

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');
    const release = page?.releases[0]?.release;

    expect({
      bands: page?.memberOf,
      releases: page?.releases.map(({ release: { id } }) => id),
      credits: release?.artistReleases,
      links: release?.releaseUrls,
      urls: urls.find.mock.calls[0]?.[0],
    }).toEqual({
      bands: [],
      releases: [idOf(10)],
      credits: [],
      links: [],
      urls: { _id: { $in: [idOf(9)] } },
    });
  });

  it('carries no track on a playable format that holds none', async () => {
    seedGraph();
    formats.find.mockReturnValueOnce(fakeQuery([{ _id: FORMAT, releaseId: OWN_RELEASE }]));

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect(page?.releases[0]?.release.digitalFormats.map(({ files }) => files)).toEqual([[]]);
  });

  it('carries a band with no release, and a link with its url', async () => {
    artists.findOne.mockReturnValueOnce(fakeQuery({ _id: ARTIST, slug: 'ceschi' }));
    answers(members, [{ _id: oid(3), artistId: BAND, memberId: ARTIST }]);
    answers(artists, [{ _id: BAND, slug: 'band' }]);
    answers(credits, [{ _id: oid(4), artistId: ARTIST, releaseId: OWN_RELEASE, position: 0 }]);
    answers(releases, [{ _id: OWN_RELEASE }]);
    answers(releaseUrls, [{ _id: oid(8), releaseId: OWN_RELEASE, urlId: oid(9) }]);
    answers(urls, [{ _id: oid(9), platform: 'BANDCAMP', url: 'https://ceschi.bandcamp.com' }]);

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect({
      band: page?.memberOf.map(({ artist: band }) => band.releases),
      links: page?.releases[0]?.release.releaseUrls.map(({ url }) => url.url),
    }).toEqual({ band: [[]], links: ['https://ceschi.bandcamp.com'] });
  });

  it('carries no release for an artist that holds none', async () => {
    artists.findOne.mockReturnValueOnce(fakeQuery({ _id: ARTIST, slug: 'ceschi' }));

    const page = await ArtistRepository.findPublishedBySlugWithReleases('ceschi');

    expect([page?.releases, page?.memberOf, page?.bioImages]).toEqual([[], [], []]);
  });

  it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
    artists.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

    await expect(ArtistRepository.findPublishedBySlugWithReleases('ceschi')).rejects.toMatchObject({
      name: 'DataError',
      code: 'UNAVAILABLE',
    });
  });
});
