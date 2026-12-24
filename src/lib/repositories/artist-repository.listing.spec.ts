/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTIST_PRIVATE_FIELDS } from '@/lib/types/domain/artist';
import {
  answers,
  artists,
  bioImages,
  credits,
  formats,
  idOf,
  members,
  oid,
  releases,
  tracks,
  usePublicArtistFakes,
  videoCredits,
  videos,
} from '@/test-utils/artist-public-rows';
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';

import { bioImageFilter } from './_internal/bio-media-filter';
import { publicArtist } from './_internal/visibility';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const EVERYTHING = { sort: 'alpha', skip: 0, take: 100 } as const;
const LEAD = oid(1);
const RELEASE = oid(10);
const FORMAT = oid(20);

const artist = (n: number, displayName: string) => ({
  _id: oid(n),
  displayName,
  firstName: displayName,
  surname: 'x',
  slug: displayName,
});

/** The index lists `rows`, with nothing related to them. */
const listing = (...rows: Array<ReturnType<typeof artist>>): void => answers(artists, rows);

describe('ArtistRepository.listListed', () => {
  beforeEach(() => {
    usePublicArtistFakes();
  });

  it('reads every listed artist with the narrow projection, paging after the order', async () => {
    const read = fakeQuery([]);
    artists.find.mockReturnValueOnce(read);

    await ArtistRepository.listListed(EVERYTHING);

    const fields = Object.keys(artists.find.mock.calls[0]?.[1] ?? {});
    expect({ fields, chain: read.chain }).toEqual({
      fields: ['_id', 'displayName', 'firstName', 'middleName', 'surname', 'title', 'suffix']
        .concat(['slug', 'akaNames', 'genres', 'instruments', 'shortBio'])
        .concat(['bornOn', 'diedOn', 'formedOn']),
      chain: [['lean']],
    });
  });

  it.each(ARTIST_PRIVATE_FIELDS)('reads no %s', async (field) => {
    await ArtistRepository.listListed(EVERYTHING);

    expect(Object.keys(artists.find.mock.calls[0]?.[1] ?? {})).not.toContain(field);
  });

  it('reads the chosen or suggested card images, in pool order', async () => {
    listing(artist(1, 'Lead'));
    const read = fakeQuery([{ _id: oid(5), artistId: LEAD, url: 'card.webp', isPrimary: true }]);
    bioImages.find.mockReturnValueOnce(read);

    const [row] = await ArtistRepository.listListed(EVERYTHING);

    expect({
      filter: bioImages.find.mock.calls[0]?.[0],
      chain: read.chain,
      urls: row?.bioImages.map(({ url }) => url),
    }).toEqual({
      filter: { artistId: { $in: [idOf(1)] }, ...bioImageFilter.displayCandidate },
      chain: [['sort', { sortOrder: 1, _id: 1 }], ['lean']],
      urls: ['card.webp'],
    });
  });

  it('names only the public members and bands', async () => {
    listing(artist(1, 'Lead'));
    answers(members, [
      { _id: oid(6), artistId: LEAD, memberId: oid(2) },
      { _id: oid(7), artistId: LEAD, memberId: oid(3) },
      { _id: oid(8), artistId: oid(4), memberId: LEAD },
    ]);
    // Only the member `2` and the band `4` are public.
    answers(artists, [artist(2, 'Member'), artist(4, 'Band')]);

    const [row] = await ArtistRepository.listListed(EVERYTHING);

    expect({
      names: artists.find.mock.calls[1]?.[0],
      members: row?.members.map(({ member }) => member.id),
      bands: row?.memberOf.map(({ artist: band }) => band.id),
    }).toEqual({
      names: {
        _id: { $in: [idOf(1), idOf(2), idOf(3), idOf(4)] },
        ...publicArtist.filter,
      },
      members: [idOf(2)],
      bands: [idOf(4)],
    });
  });

  it("carries each release with its playable first track and its credits' public gate", async () => {
    listing(artist(1, 'Lead'));
    answers(credits, [{ _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 }]);
    answers(releases, [{ _id: RELEASE, title: 'Bring Us', releasedOn: new Date('2020-01-01') }]);
    answers(credits, [{ _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 }]);
    answers(artists, [], [{ _id: LEAD, slug: 'lead', publishedOn: new Date('2020-01-01') }]);
    answers(formats, [{ _id: FORMAT, releaseId: RELEASE }]);
    tracks.aggregate.mockReturnValueOnce(
      fakeQuery([{ first: { _id: oid(30), formatId: FORMAT, s3Key: 'a/1.mp3' } }])
    );

    const [row] = await ArtistRepository.listListed(EVERYTHING);

    expect(
      row?.releases.map(({ release }) => [release.digitalFormats, release.artistReleases])
    ).toEqual([
      [
        [{ files: [{ s3Key: 'a/1.mp3' }] }],
        [
          {
            artistId: idOf(1),
            artist: {
              id: idOf(1),
              firstName: null,
              surname: null,
              displayName: null,
              slug: 'lead',
              publishedOn: new Date('2020-01-01'),
              deletedOn: null,
            },
          },
        ],
      ],
    ]);
  });

  it('reads the release date of each live video, judged at the moment the filter was', async () => {
    listing(artist(1, 'Lead'));
    answers(videoCredits, [{ _id: oid(11), artistId: LEAD, videoId: oid(12) }]);
    answers(videos, [{ _id: oid(12), releasedOn: new Date('2024-01-01') }]);

    const [row] = await ArtistRepository.listListed(EVERYTHING);

    const [, filterRead] = videos.distinct.mock.calls[0] ?? [];
    expect([
      row?.videoArtists,
      videos.find.mock.calls[0]?.[1],
      videos.find.mock.calls[0]?.[0],
    ]).toEqual([
      [{ video: { releasedOn: new Date('2024-01-01') } }],
      { releasedOn: 1 },
      { _id: { $in: [idOf(12)] }, archivedAt: null, publishedAt: filterRead.publishedAt },
    ]);
  });

  it('orders A–Z and slices the requested page', async () => {
    listing(artist(1, 'Charlie'), artist(2, 'alpha'), artist(3, 'Bravo'));

    const page = await ArtistRepository.listListed({ sort: 'alpha', skip: 1, take: 1 });

    expect(page.map(({ displayName }) => displayName)).toEqual(['Bravo']);
  });

  it('orders by the newest live video when asked for the newest first', async () => {
    listing(artist(1, 'Alpha'), artist(2, 'Zulu'));
    answers(videoCredits, [
      { _id: oid(11), artistId: oid(1), videoId: oid(12) },
      { _id: oid(13), artistId: oid(2), videoId: oid(14) },
    ]);
    answers(videos, [
      { _id: oid(12), releasedOn: new Date('2001-01-01') },
      { _id: oid(14), releasedOn: new Date('2024-01-01') },
    ]);

    const page = await ArtistRepository.listListed({ ...EVERYTHING, sort: 'newest' });

    expect(page.map(({ displayName }) => displayName)).toEqual(['Zulu', 'Alpha']);
  });

  it('carries empty relations for an artist with nothing related, and no dangling release', async () => {
    listing(artist(1, 'Lead'));
    answers(credits, [
      { _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 },
      { _id: oid(8), artistId: LEAD, releaseId: oid(99), position: 1 },
    ]);
    answers(releases, [{ _id: RELEASE, title: 'Bring Us', releasedOn: new Date('2020-01-01') }]);

    const [row] = await ArtistRepository.listListed(EVERYTHING);

    expect(row).toMatchObject({
      bioImages: [],
      members: [],
      memberOf: [],
      releases: [{ release: { id: idOf(10), digitalFormats: [], artistReleases: [] } }],
      videoArtists: [],
    });
  });

  // The index answers 503 to an outage only when the failure carries the code.
  it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
    artists.find.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

    await expect(ArtistRepository.listListed(EVERYTHING)).rejects.toMatchObject({
      name: 'DataError',
      code: 'UNAVAILABLE',
    });
  });
});
