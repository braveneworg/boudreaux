/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { ArtistWithReleaseGraph } from '@/lib/types/domain/artist';
import { fieldsOf, keysOf, undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import {
  CREDIT_FIELDS,
  FILE_FIELDS,
  FORMAT_FIELDS,
  IMAGE_FIELDS,
  PAGE_IMAGE_FIELDS,
  PAGE_ONLY_FIELDS,
  RELEASE_FIELDS,
  RELEASE_RELATIONS,
  URL_FIELDS,
} from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistRepository } from './artist-repository';

// Contract: the public artist page read on a real MongoDB. A draft or
// deleted artist reads as absent. The graph carries the page's display-image
// candidates in pool order, the artist's release joins and every band's
// (hidden bands included: the page model drops them), and on each release
// its images, the full credit order (hidden artists included), the playable
// format with its first track only, and its links. Every level carries
// exactly its fields, none undefined. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const PAST = new Date('2026-01-01T00:00:00.000Z');

const ids = {
  artist: '',
  hiddenCredit: '',
  band: '',
  hiddenBand: '',
  ownRelease: '',
  bandRelease: '',
  firstImage: '',
  secondImage: '',
  chosenBio: '',
  altBio: '',
  link: '',
};
let read: ArtistWithReleaseGraph | null = null;

/** A listed release, crediting each artist at the position given beside it. */
const seedRelease = async (
  title: string,
  credits: Array<[artistId: string, position: number]>
): Promise<string> => {
  const releaseId = await seed('release', { title: `${prefix}${title}`, publishedAt: PAST });
  for (const [artistId, position] of credits) {
    await seed('artistRelease', { artistId, releaseId, position });
  }
  return releaseId;
};

const seedFormat = async (releaseId: string, formatType: string, files: number): Promise<void> => {
  const formatId = await seed('releaseDigitalFormat', { releaseId, formatType });
  for (let trackNumber = files; trackNumber >= 1; trackNumber -= 1) {
    await seed('releaseDigitalFormatFile', {
      formatId,
      trackNumber,
      s3Key: `${prefix}${trackNumber}`,
    });
  }
};

beforeAll(async () => {
  ids.artist = await seed('artist', { slug: `${prefix}artist`, publishedOn: PAST });
  ids.hiddenCredit = await seed('artist', { slug: `${prefix}hidden-credit` });
  ids.band = await seed('artist', { slug: `${prefix}band`, publishedOn: PAST });
  ids.hiddenBand = await seed('artist', { slug: `${prefix}hidden-band` });
  await seed('artist', { slug: `${prefix}draft` });
  await seed('artist', { slug: `${prefix}deleted`, publishedOn: PAST, deletedOn: PAST });
  await seed('artistMember', { artistId: ids.band, memberId: ids.artist });
  await seed('artistMember', { artistId: ids.hiddenBand, memberId: ids.artist });

  ids.altBio = await seed('artistBioImage', { artistId: ids.artist, sortOrder: 2, alt: 'alt' });
  ids.chosenBio = await seed('artistBioImage', {
    artistId: ids.artist,
    sortOrder: 1,
    displayOrder: 0,
  });
  await seed('artistBioImage', { artistId: ids.artist, sortOrder: 0, isPrimary: true });

  // Stored hidden artist first, at position 1: the position order wins, not insertion.
  ids.ownRelease = await seedRelease('own', [
    [ids.hiddenCredit, 1],
    [ids.artist, 0],
  ]);
  ids.secondImage = await seed('image', { releaseId: ids.ownRelease, sortOrder: 1 });
  ids.firstImage = await seed('image', { releaseId: ids.ownRelease, sortOrder: 0 });
  await seedFormat(ids.ownRelease, 'MP3_320KBPS', 2);
  await seedFormat(ids.ownRelease, 'FLAC', 1);
  const urlId = await seed('url', { artistId: ids.artist, releaseId: ids.ownRelease });
  ids.link = await seed('releaseUrl', { releaseId: ids.ownRelease, urlId });

  ids.bandRelease = await seedRelease('band', [[ids.band, 0]]);
  read = await ArtistRepository.findPublishedBySlugWithReleases(`${prefix}artist`);
});

afterAll(async () => {
  await removeSeeded();
});

const ownRelease = () => read?.releases[0]?.release;

describe('ArtistRepository.findPublishedBySlugWithReleases (Docker Mongo contract)', () => {
  it.each(['draft', 'deleted', 'missing'])('reads a %s artist as absent', async (label) => {
    expect(await ArtistRepository.findPublishedBySlugWithReleases(`${prefix}${label}`)).toBeNull();
  });

  it('carries the page fields, and no level leaves a field undefined', () => {
    expect([keysOf(read ?? {}), undefinedPaths(read)]).toEqual([
      fieldsOf(CREDIT_FIELDS, PAGE_ONLY_FIELDS, ['bioImages', 'releases', 'memberOf']),
      [],
    ]);
  });

  it('carries the display-image candidates in pool order, with the page image fields', () => {
    expect([read?.bioImages.map(({ id }) => id), keysOf(read?.bioImages[0] ?? {})]).toEqual([
      [ids.chosenBio, ids.altBio],
      fieldsOf(PAGE_IMAGE_FIELDS),
    ]);
  });

  it("carries the artist's own release join with the release fields", () => {
    expect({
      releases: read?.releases.map(({ release }) => release.id),
      join: keysOf(read?.releases[0] ?? {}),
      release: keysOf(ownRelease() ?? {}),
    }).toEqual({
      releases: [ids.ownRelease],
      join: ['artistId', 'id', 'position', 'release', 'releaseId'],
      release: fieldsOf(RELEASE_FIELDS, RELEASE_RELATIONS),
    });
  });

  it("carries a release's images, and its links with their url", () => {
    const release = ownRelease();
    expect({
      images: release?.images.map(({ id }) => id).sort(),
      image: keysOf(release?.images[0] ?? {}),
      links: release?.releaseUrls.map(({ id, url }) => [id, keysOf(url)]),
      link: keysOf(release?.releaseUrls[0] ?? {}),
    }).toEqual({
      images: [ids.firstImage, ids.secondImage].sort(),
      image: fieldsOf(IMAGE_FIELDS),
      links: [[ids.link, fieldsOf(URL_FIELDS)]],
      link: ['id', 'releaseId', 'url', 'urlId'],
    });
  });

  it('carries the full credit order, hidden artists included, with the credit fields', () => {
    const credits = ownRelease()?.artistReleases ?? [];
    expect({
      order: credits.map(({ artistId, artist }) => [artistId, artist.id]),
      join: keysOf(credits[0] ?? {}),
      artist: keysOf(credits[0]?.artist ?? {}),
    }).toEqual({
      order: [
        [ids.artist, ids.artist],
        [ids.hiddenCredit, ids.hiddenCredit],
      ],
      join: ['artist', 'artistId', 'id', 'position', 'releaseId'],
      artist: fieldsOf(CREDIT_FIELDS),
    });
  });

  it('carries the playable format with its first track only', () => {
    const formats = ownRelease()?.digitalFormats ?? [];
    expect({
      formats: formats.map(({ formatType, files }) => [
        formatType,
        files.map(({ trackNumber }) => trackNumber),
      ]),
      format: keysOf(formats[0] ?? {}),
      file: keysOf(formats[0]?.files[0] ?? {}),
      fileSize: typeof formats[0]?.files[0]?.fileSize,
    }).toEqual({
      formats: [['MP3_320KBPS', [1]]],
      format: fieldsOf(FORMAT_FIELDS, ['files']),
      file: fieldsOf(FILE_FIELDS),
      fileSize: 'bigint',
    });
  });

  it('carries every band, hidden ones included, each with the credit fields and its releases', () => {
    const bands = [...(read?.memberOf ?? [])].sort((a, b) => a.artistId.localeCompare(b.artistId));
    const expected = [
      [ids.band, [ids.bandRelease]],
      [ids.hiddenBand, []],
    ].sort(([a], [b]) => String(a).localeCompare(String(b)));
    expect({
      bands: bands.map(({ artistId, artist }) => [
        artistId,
        artist.releases.map(({ release }) => release.id),
      ]),
      join: keysOf(bands[0] ?? {}),
      band: keysOf(bands[0]?.artist ?? {}),
    }).toEqual({
      bands: expected,
      join: ['artist', 'artistId', 'id', 'memberId'],
      band: fieldsOf(CREDIT_FIELDS, ['releases']),
    });
  });
});
