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
  images,
  oid,
  releases,
  tracks,
  usePublicArtistFakes,
  videoCredits,
  videos,
} from '@/test-utils/artist-public-rows';
import { fakeQuery, NO_SERVER } from '@/test-utils/fake-data-model';

import { listedRelease } from './_internal/visibility';
import { ArtistRepository } from './artist-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const LEAD = oid(1);
const RELEASE = oid(10);
const SEARCHES = [
  ['the playlist search', ArtistRepository.searchPublished],
  ['the home search', ArtistRepository.searchForHomeNav],
] as const;

const artist = (n: number, displayName: string) => ({
  _id: oid(n),
  displayName,
  firstName: displayName,
  surname: 'x',
  slug: displayName,
});

/** The lead artist holds one release with two images. */
const leadWithRelease = (): void => {
  answers(artists, [artist(1, 'Lead')]);
  answers(credits, [{ _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 }]);
  answers(releases, [
    { _id: RELEASE, title: 'Bring Us', coverArt: '', releasedOn: new Date('2020-01-01') },
  ]);
  answers(images, [
    { _id: oid(5), releaseId: RELEASE, src: 'first.webp', altText: 'first', sortOrder: 0 },
    { _id: oid(6), releaseId: RELEASE, src: 'second.webp', altText: null, sortOrder: 1 },
  ]);
};

describe('ArtistRepository searches', () => {
  beforeEach(() => {
    usePublicArtistFakes();
  });

  describe.each(SEARCHES)('%s', (_, search) => {
    it('reads the name fields and slug only, never a private field', async () => {
      await search({ search: 'lead' });

      const fields = Object.keys(artists.find.mock.calls[0]?.[1] ?? {});
      expect([fields, ARTIST_PRIVATE_FIELDS.filter((field) => fields.includes(field))]).toEqual([
        ['_id', 'displayName', 'firstName', 'middleName', 'surname', 'title', 'suffix', 'slug'],
        [],
      ]);
    });

    it('orders by displayed name and reads the relations of the requested page only', async () => {
      answers(artists, [artist(1, 'Charlie'), artist(2, 'alpha'), artist(3, 'Bravo')]);

      const page = await search({ search: 'x', skip: 1, take: 1 });

      expect([page.map(({ slug }) => slug), bioImages.find.mock.calls[0]?.[0]]).toMatchObject([
        ['Bravo'],
        { artistId: { $in: [idOf(3)] } },
      ]);
    });

    it('carries empty relations for a match with nothing related, and no dangling release', async () => {
      answers(artists, [artist(1, 'Lead')]);
      answers(credits, [{ _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 }]);

      const [match] = await search({ search: 'lead' });

      expect(match).toMatchObject({ bioImages: [], releases: [] });
    });

    it('carries a release with no image without a cover', async () => {
      answers(artists, [artist(1, 'Lead')]);
      answers(credits, [{ _id: oid(9), artistId: LEAD, releaseId: RELEASE, position: 0 }]);
      answers(releases, [{ _id: RELEASE, title: 'Bring Us', releasedOn: new Date('2020-01-01') }]);
      // On the home search the release must be playable to be listed at all.
      answers(formats, [], [{ _id: oid(20), releaseId: RELEASE }]);
      tracks.aggregate.mockReturnValueOnce(
        fakeQuery([{ first: { _id: oid(30), formatId: oid(20), s3Key: 'a/1.mp3' } }])
      );

      const [match] = await search({ search: 'lead' });

      expect(match?.releases.map(({ release }) => release.images)).toEqual([[]]);
    });

    it('reads the search card image fields', async () => {
      answers(artists, [artist(1, 'Lead')]);

      await search({ search: 'lead' });

      expect(Object.keys(bioImages.find.mock.calls[0]?.[1] ?? {})).toEqual([
        'url',
        'thumbnailUrl',
        'alt',
        'isPrimary',
        'displayOrder',
        'artistId',
      ]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      artists.find.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(search({ search: 'lead' })).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  it('carries each release join with its title and first cover on the playlist search', async () => {
    leadWithRelease();

    const [match] = await ArtistRepository.searchPublished({ search: 'lead' });

    expect(match?.releases).toEqual([
      {
        release: {
          id: idOf(10),
          title: 'Bring Us',
          coverArt: '',
          publishedAt: null,
          deletedOn: null,
          images: [{ src: 'first.webp', altText: 'first' }],
        },
      },
    ]);
  });

  it('lists only the listed releases that can be played on the home search', async () => {
    leadWithRelease();
    // The first read is the filter's; the second, the release graph's.
    answers(formats, [], [{ _id: oid(20), releaseId: RELEASE }]);
    tracks.aggregate.mockReturnValueOnce(
      fakeQuery([{ first: { _id: oid(30), formatId: oid(20), s3Key: 'a/1.mp3' } }])
    );

    const [match] = await ArtistRepository.searchForHomeNav({ search: 'lead' });

    expect([
      releases.find.mock.calls[0]?.[0],
      match?.releases.map(({ release }) => release.digitalFormats),
    ]).toEqual([
      { _id: { $in: [idOf(10)] }, ...listedRelease.filter },
      [[{ files: [{ s3Key: 'a/1.mp3' }] }]],
    ]);
  });

  it('leaves out a listed release with no track on the home search', async () => {
    leadWithRelease();
    // The first read is the filter's; the second, the release graph's.
    answers(formats, [], [{ _id: oid(20), releaseId: RELEASE }]);

    const [match] = await ArtistRepository.searchForHomeNav({ search: 'lead' });

    expect(match?.releases).toEqual([]);
  });

  it('lists the live videos newest first, judged at the moment the filter was', async () => {
    answers(artists, [artist(1, 'Lead')]);
    answers(videoCredits, [
      { _id: oid(11), artistId: LEAD, videoId: oid(12) },
      { _id: oid(13), artistId: LEAD, videoId: oid(14) },
    ]);
    answers(videos, [
      { _id: oid(12), title: 'Old', releasedOn: new Date('2001-01-01'), s3Key: 'old' },
      { _id: oid(14), title: 'New', releasedOn: new Date('2024-01-01'), s3Key: 'new' },
    ]);

    const [match] = await ArtistRepository.searchForHomeNav({ search: 'lead' });

    const [, filterRead] = videos.distinct.mock.calls[0] ?? [];
    expect({
      titles: match?.videoArtists.map(({ video }) => video.title),
      fields: Object.keys(videos.find.mock.calls[0]?.[1] ?? {}),
      liveAt: videos.find.mock.calls[0]?.[0].publishedAt,
    }).toEqual({
      titles: ['New', 'Old'],
      fields: ['_id', 'title', 'posterUrl', 'releasedOn', 'durationSeconds', 's3Key'],
      liveAt: filterRead.publishedAt,
    });
  });
});
