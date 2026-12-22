/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { fieldsOf, keysOf } from '@/test-utils/contract-db/graph-shape';
import { RELEASE_FIELDS } from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ReleaseRepository } from './release-repository';

// Contract: the release listings on a real MongoDB. The admin's shows every
// release its filters ask for, newest stored first, with three covers and
// the full credits; the public's shows listed releases only, newest
// released first, with one cover, the links and the playable format's first
// track. The public artist filter and the byline rule have contracts of
// their own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
// A word no other spec's rows hold, so a search sees only these.
const word = `zq${randomUUID().replaceAll('-', '')}`;
const month = (n: number): Date => new Date(Date.UTC(2026, n, 1));
const ids: Record<string, string> = {};

beforeAll(async () => {
  ids.lead = await seed('artist', {
    displayName: `Lead ${word}`,
    firstName: 'Lea',
    surname: 'Der',
    slug: `${prefix}lead`,
    publishedOn: month(0),
  });
  ids.hidden = await seed('artist', { displayName: `Hidden ${word}` });
  ids.listed = await seed('release', {
    title: `${prefix}Alpha ${word}`,
    createdAt: month(1),
    releasedOn: month(5),
    publishedAt: month(1),
  });
  ids.byCatalog = await seed('release', {
    catalogNumber: `CAT-${word}`,
    createdAt: month(2),
    releasedOn: month(6),
    publishedAt: month(2),
  });
  ids.byDescription = await seed('release', {
    description: `About ${word}`,
    createdAt: month(3),
    releasedOn: month(4),
    publishedAt: month(3),
  });
  ids.byArtist = await seed('release', { releasedOn: month(3), publishedAt: month(3) });
  ids.byHidden = await seed('release', { releasedOn: month(2), publishedAt: month(3) });
  ids.draft = await seed('release', { title: `${prefix}Draft ${word}`, createdAt: month(4) });
  ids.deleted = await seed('release', {
    title: `${prefix}Gone ${word}`,
    createdAt: month(5),
    publishedAt: month(1),
    deletedOn: month(5),
  });
  await seed('artistRelease', { artistId: ids.hidden, releaseId: ids.listed, position: 1 });
  await seed('artistRelease', { artistId: ids.lead, releaseId: ids.listed, position: 0 });
  await seed('artistRelease', { artistId: ids.lead, releaseId: ids.byArtist, position: 0 });
  await seed('artistRelease', { artistId: ids.hidden, releaseId: ids.byHidden, position: 0 });
  for (const sortOrder of [4, 3, 2, 1]) {
    await seed('image', {
      releaseId: ids.listed,
      sortOrder,
      src: `${sortOrder}.webp`,
      altText: 'A',
    });
  }
  const url = await seed('url', { platform: 'BANDCAMP', url: 'https://example.com/a' });
  await seed('releaseUrl', { releaseId: ids.listed, urlId: url });
  const mp3 = await seed('releaseDigitalFormat', {
    releaseId: ids.listed,
    formatType: 'MP3_320KBPS',
  });
  const flac = await seed('releaseDigitalFormat', { releaseId: ids.listed, formatType: 'FLAC' });
  await seed('releaseDigitalFormatFile', { formatId: mp3, trackNumber: 2, s3Key: 'k/2.mp3' });
  await seed('releaseDigitalFormatFile', { formatId: mp3, trackNumber: 1, s3Key: 'k/1.mp3' });
  await seed('releaseDigitalFormatFile', { formatId: flac, trackNumber: 1, s3Key: 'k/1.flac' });
});

afterAll(async () => {
  await removeSeeded();
});

/** The admin listing's ids for these filters. */
const listed = async (
  filters: Parameters<typeof ReleaseRepository.findMany>[0]
): Promise<string[]> => (await ReleaseRepository.findMany(filters)).map(({ id }) => id);

/** The public listing's ids for these filters. */
const shown = async (
  filters: Parameters<typeof ReleaseRepository.findPublished>[0]
): Promise<string[]> => (await ReleaseRepository.findPublished(filters)).map(({ id }) => id);

describe('ReleaseRepository.findMany (Docker Mongo contract)', () => {
  it('lists newest stored first, by page, leaving deleted releases out unless asked', async () => {
    expect({
      all: await listed({ search: word }),
      deleted: await listed({ search: word, deleted: true }),
      page: await listed({ search: word, skip: 1, take: 2 }),
    }).toEqual({
      all: [ids.draft, ids.byDescription, ids.byCatalog, ids.listed],
      deleted: [ids.deleted, ids.draft, ids.byDescription, ids.byCatalog, ids.listed],
      page: [ids.byDescription, ids.byCatalog],
    });
  });

  it('filters by publication, by credited artist and by id', async () => {
    const artistIds = [ids.lead];

    expect({
      published: await listed({ search: word, published: true }),
      drafts: await listed({ search: word, published: false }),
      credited: (await listed({ artistIds })).sort(),
      creditedSearch: await listed({ artistIds, search: word }),
      named: await listed({ ids: [ids.byHidden, ids.deleted] }),
      none: await listed({ ids: [] }),
    }).toEqual({
      published: [ids.byDescription, ids.byCatalog, ids.listed],
      drafts: [ids.draft],
      credited: [ids.listed, ids.byArtist].sort(),
      creditedSearch: [ids.listed],
      named: [ids.byHidden],
      none: [],
    });
  });

  it('carries the scalars, three covers in sort order and every credit in order', async () => {
    const [release] = await ReleaseRepository.findMany({ ids: [ids.listed] });

    expect({
      keys: keysOf(release),
      images: release.images.map(({ src }) => src),
      credits: release.artistReleases.map(({ artistId, artist }) => [artistId, artist.displayName]),
    }).toEqual({
      keys: fieldsOf(RELEASE_FIELDS, ['images', 'artistReleases']),
      images: ['1.webp', '2.webp', '3.webp'],
      credits: [
        [ids.lead, `Lead ${word}`],
        [ids.hidden, `Hidden ${word}`],
      ],
    });
  });
});

describe('ReleaseRepository.findPublished (Docker Mongo contract)', () => {
  it('searches listed releases and public artists’ names, newest released first, by page', async () => {
    expect({
      all: await shown({ search: word.toUpperCase() }),
      page: await shown({ search: word, skip: 1, take: 2 }),
      artist: await shown({ search: word, artist: `${prefix}lead` }),
    }).toEqual({
      all: [ids.byCatalog, ids.listed, ids.byDescription, ids.byArtist],
      page: [ids.listed, ids.byDescription],
      artist: [ids.listed, ids.byArtist],
    });
  });

  it('carries the listing projection and nothing more', async () => {
    const found = await ReleaseRepository.findPublished({ search: `Alpha ${word}` });

    expect(found).toEqual([
      {
        id: ids.listed,
        title: `${prefix}Alpha ${word}`,
        coverArt: expect.any(String),
        releasedOn: month(5),
        description: null,
        formats: ['DIGITAL'],
        catalogNumber: null,
        images: [{ src: '1.webp', altText: 'A' }],
        artistReleases: [
          {
            artist: {
              id: ids.lead,
              firstName: 'Lea',
              surname: 'Der',
              displayName: `Lead ${word}`,
              slug: `${prefix}lead`,
              publishedOn: month(0),
              deletedOn: null,
            },
          },
          { artist: expect.objectContaining({ id: ids.hidden, publishedOn: null }) },
        ],
        releaseUrls: [{ url: { platform: 'BANDCAMP', url: 'https://example.com/a' } }],
        digitalFormats: [{ files: [{ s3Key: 'k/1.mp3' }] }],
      },
    ]);
  });
});

describe('ReleaseRepository.findPublishedWithTracks (Docker Mongo contract)', () => {
  it('reads a listed release with every cover, the credited names and its tracks in order', async () => {
    const release = await ReleaseRepository.findPublishedWithTracks(ids.listed);

    expect({
      keys: keysOf(release ?? {}),
      images: release?.images.map(({ src }) => src),
      artist: keysOf(release?.artistReleases[0]?.artist ?? {}),
      credit: keysOf(release?.artistReleases[0] ?? {}),
      tracks: release?.digitalFormats.map(({ files }) => files.map(({ s3Key }) => s3Key)),
      urls: release?.releaseUrls.map(({ url }) => url.platform),
      draft: await ReleaseRepository.findPublishedWithTracks(ids.draft),
    }).toEqual({
      keys: fieldsOf(RELEASE_FIELDS, ['images', 'artistReleases', 'digitalFormats', 'releaseUrls']),
      images: ['1.webp', '2.webp', '3.webp', '4.webp'],
      artist: fieldsOf(
        ['id', 'firstName', 'middleName', 'surname', 'displayName', 'title', 'suffix'],
        ['publishedOn', 'deletedOn']
      ),
      credit: ['artist'],
      tracks: [['k/1.mp3', 'k/2.mp3']],
      urls: ['BANDCAMP'],
      draft: null,
    });
  });
});
