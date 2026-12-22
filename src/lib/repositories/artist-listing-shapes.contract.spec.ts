/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { fieldsOf, keysOf, undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import {
  LISTING_IMAGE_FIELDS,
  LISTING_NAME_FIELDS,
} from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: what the artists index, the playlist search and the home search
// load for one match on a real MongoDB. Which artists match is pinned by
// `artist-home-search.contract.spec.ts`; this pins each match's graph: the
// display-image candidates in pool order, only the public members and
// bands, the release joins each read keeps, the release images and the
// playable format's first track, the credit order, the live videos, and
// exactly the fields of each level, none undefined. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const TOKEN = `ls${randomUUID().replaceAll('-', '')}`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const PAST = new Date('2026-01-01T00:00:00.000Z');
const OLDER = new Date('2025-01-01T00:00:00.000Z');
const FUTURE = new Date('2100-01-01T00:00:00.000Z');
const EVERY = 1_000;

const ids = {
  lead: '',
  guest: '',
  member: '',
  band: '',
  listed: '',
  draft: '',
  chosen: '',
  suggested: '',
  live: '',
};

const seedArtist = (label: string, published = true): Promise<string> =>
  seed('artist', {
    surname: TOKEN,
    slug: `${prefix}${label}`,
    ...(published && { publishedOn: PAST }),
  });

const seedRelease = async (label: string, publishedAt?: Date): Promise<string> => {
  const releaseId = await seed('release', {
    title: `${prefix}${label}`,
    releasedOn: PAST,
    ...(publishedAt && { publishedAt }),
  });
  await seed('artistRelease', { artistId: ids.lead, releaseId, position: 1 });
  return releaseId;
};

beforeAll(async () => {
  ids.lead = await seedArtist('lead');
  ids.guest = await seedArtist('guest');
  ids.member = await seedArtist('member');
  ids.band = await seedArtist('band');
  const hiddenMember = await seedArtist('hidden-member', false);
  const hiddenBand = await seedArtist('hidden-band', false);
  await seed('artistMember', { artistId: ids.lead, memberId: ids.member });
  await seed('artistMember', { artistId: ids.lead, memberId: hiddenMember });
  await seed('artistMember', { artistId: ids.band, memberId: ids.lead });
  await seed('artistMember', { artistId: hiddenBand, memberId: ids.lead });

  ids.suggested = await seed('artistBioImage', {
    artistId: ids.lead,
    sortOrder: 2,
    isPrimary: true,
  });
  ids.chosen = await seed('artistBioImage', { artistId: ids.lead, sortOrder: 1, displayOrder: 0 });
  await seed('artistBioImage', { artistId: ids.lead, sortOrder: 0, alt: 'not a card image' });

  ids.listed = await seedRelease('listed', PAST);
  await seed('artistRelease', { artistId: ids.guest, releaseId: ids.listed, position: 0 });
  await seed('image', { releaseId: ids.listed, sortOrder: 1, src: 'second' });
  await seed('image', { releaseId: ids.listed, sortOrder: 0, src: 'first' });
  for (const formatType of ['FLAC', 'MP3_320KBPS']) {
    const formatId = await seed('releaseDigitalFormat', { releaseId: ids.listed, formatType });
    for (const trackNumber of [2, 1]) {
      await seed('releaseDigitalFormatFile', {
        formatId,
        trackNumber,
        s3Key: `${formatType}/${trackNumber}`,
      });
    }
  }
  ids.draft = await seedRelease('draft');

  ids.live = await seed('video', { publishedAt: PAST, releasedOn: OLDER, title: `${prefix}live` });
  const scheduled = await seed('video', { publishedAt: FUTURE, title: `${prefix}scheduled` });
  await seed('videoArtist', { videoId: ids.live, artistId: ids.lead });
  await seed('videoArtist', { videoId: scheduled, artistId: ids.lead });
});

afterAll(async () => {
  await removeSeeded();
});

const leadOf = <T extends { slug: string }>(matches: T[]): T | undefined =>
  matches.find(({ slug }) => slug === `${prefix}lead`);

const indexRow = async () =>
  leadOf(await ArtistRepository.listListed({ search: TOKEN, sort: 'alpha', skip: 0, take: EVERY }));
const playlistMatch = async () =>
  leadOf(await ArtistRepository.searchPublished({ search: TOKEN, take: EVERY }));
const homeMatch = async () =>
  leadOf(await ArtistRepository.searchForHomeNav({ search: TOKEN, take: EVERY }));

describe('the artists index row (Docker Mongo contract)', () => {
  it('carries its fields, none undefined, and its card images in pool order', async () => {
    const row = await indexRow();
    expect({
      keys: keysOf(row ?? {}),
      undefinedPaths: undefinedPaths(row),
      images: row?.bioImages.map(({ id }) => id),
      image: keysOf(row?.bioImages[0] ?? {}),
    }).toEqual({
      keys: fieldsOf(LISTING_NAME_FIELDS, [
        'slug',
        'akaNames',
        'genres',
        'instruments',
        'shortBio',
        'bornOn',
        'diedOn',
        'formedOn',
        'bioImages',
        'members',
        'memberOf',
        'releases',
        'videoArtists',
      ]),
      undefinedPaths: [],
      images: [ids.chosen, ids.suggested],
      image: fieldsOf(LISTING_IMAGE_FIELDS),
    });
  });

  it('names only the public members and bands, by their name fields', async () => {
    const row = await indexRow();
    expect({
      members: row?.members.map(({ member }) => member.id),
      bands: row?.memberOf.map(({ artist }) => artist.id),
      name: keysOf(row?.members[0]?.member ?? {}),
    }).toEqual({ members: [ids.member], bands: [ids.band], name: fieldsOf(LISTING_NAME_FIELDS) });
  });

  it("keeps every release join, with the playable format's first track and the credit order", async () => {
    const releases = (await indexRow())?.releases ?? [];
    const listed = releases.find(({ release }) => release.id === ids.listed)?.release;
    expect({
      releases: releases.map(({ release }) => release.id).sort(),
      release: keysOf(listed ?? {}),
      formats: listed?.digitalFormats,
      credits: listed?.artistReleases.map(({ artistId, artist }) => [artistId, keysOf(artist)]),
    }).toEqual({
      releases: [ids.draft, ids.listed].sort(),
      release: fieldsOf([
        'id',
        'title',
        'releasedOn',
        'publishedAt',
        'deletedOn',
        'digitalFormats',
        'artistReleases',
      ]),
      formats: [{ files: [{ s3Key: 'MP3_320KBPS/1' }] }],
      credits: [ids.guest, ids.lead].map((id) => [
        id,
        fieldsOf(['id', 'firstName', 'surname', 'displayName', 'slug', 'publishedOn', 'deletedOn']),
      ]),
    });
  });

  it('reads the release date of each live video only', async () => {
    expect((await indexRow())?.videoArtists).toEqual([{ video: { releasedOn: OLDER } }]);
  });
});

describe('the playlist search match (Docker Mongo contract)', () => {
  it("carries its fields, its card images, and every release join's search fields", async () => {
    const match = await playlistMatch();
    const listed = match?.releases.find(({ release }) => release.id === ids.listed)?.release;
    expect({
      keys: keysOf(match ?? {}),
      undefinedPaths: undefinedPaths(match),
      image: keysOf(match?.bioImages[0] ?? {}),
      images: match?.bioImages.length,
      releases: match?.releases.map(({ release }) => release.id).sort(),
      release: keysOf(listed ?? {}),
      covers: listed?.images,
    }).toEqual({
      keys: fieldsOf(LISTING_NAME_FIELDS, ['slug', 'bioImages', 'releases']),
      undefinedPaths: [],
      image: fieldsOf(['url', 'thumbnailUrl', 'alt', 'isPrimary', 'displayOrder']),
      images: 2,
      releases: [ids.draft, ids.listed].sort(),
      release: fieldsOf(['id', 'title', 'coverArt', 'images', 'publishedAt', 'deletedOn']),
      covers: [{ src: 'first', altText: null }],
    });
  });
});

describe('the home search match (Docker Mongo contract)', () => {
  it('carries its fields, its playable listed releases, and its live videos', async () => {
    const match = await homeMatch();
    expect({
      keys: keysOf(match ?? {}),
      undefinedPaths: undefinedPaths(match),
      releases: match?.releases.map(({ release }) => [
        release.id,
        keysOf(release),
        release.images,
        release.digitalFormats,
      ]),
      videos: match?.videoArtists.map(({ video }) => [video.id, keysOf(video)]),
    }).toEqual({
      keys: fieldsOf(LISTING_NAME_FIELDS, ['slug', 'bioImages', 'releases', 'videoArtists']),
      undefinedPaths: [],
      releases: [
        [
          ids.listed,
          fieldsOf(['id', 'title', 'coverArt', 'releasedOn', 'images', 'digitalFormats']),
          [{ src: 'first', altText: null }],
          [{ files: [{ s3Key: 'MP3_320KBPS/1' }] }],
        ],
      ],
      videos: [
        [
          ids.live,
          fieldsOf(['id', 'title', 'posterUrl', 'releasedOn', 'durationSeconds', 's3Key']),
        ],
      ],
    });
  });
});
