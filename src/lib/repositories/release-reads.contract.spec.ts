/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import type { Release } from '@/lib/types/domain/release';
import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { fieldsOf, keysOf } from '@/test-utils/contract-db/graph-shape';
import {
  FILE_FIELDS,
  FORMAT_FIELDS,
  IMAGE_FIELDS,
  RELEASE_FIELDS,
  RELEASE_RELATIONS,
  URL_FIELDS,
} from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ReleaseRepository } from './release-repository';

// Contract: one release on a real MongoDB, read by id. The admin's read
// carries the whole graph, withdrawn formats and hidden artists included;
// the public reads see a listed release only. Listings, the delete, the
// credit writes and the artist filter have contracts of their own. Runs
// only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const JANUARY = new Date('2026-01-01T00:00:00.000Z');
const MARCH = new Date('2026-03-01T00:00:00.000Z');
const missing = new ObjectId().toHexString();
const ids: Record<string, string> = {};

beforeAll(async () => {
  ids.lead = await seed('artist', {
    displayName: 'Lead',
    slug: `${prefix}lead`,
    publishedOn: JANUARY,
  });
  ids.hidden = await seed('artist', { displayName: 'Hidden', slug: `${prefix}hidden` });
  ids.listed = await seed('release', {
    title: `${prefix}Listed`,
    releasedOn: JANUARY,
    publishedAt: JANUARY,
  });
  ids.newer = await seed('release', { releasedOn: MARCH, publishedAt: MARCH });
  ids.draft = await seed('release', { title: `${prefix}Draft` });
  ids.deleted = await seed('release', { publishedAt: JANUARY, deletedOn: MARCH });
  // Stored out of order: positions, sort orders and track numbers decide.
  await seed('artistRelease', { artistId: ids.hidden, releaseId: ids.listed, position: 1 });
  await seed('artistRelease', { artistId: ids.lead, releaseId: ids.listed, position: 0 });
  for (const releaseId of [ids.newer, ids.draft, ids.deleted]) {
    await seed('artistRelease', { artistId: ids.lead, releaseId, position: 0 });
  }
  ids.back = await seed('image', { releaseId: ids.listed, sortOrder: 2, src: 'back.webp' });
  ids.front = await seed('image', { releaseId: ids.listed, sortOrder: 1, src: 'front.webp' });
  ids.flac = await seed('releaseDigitalFormat', { releaseId: ids.listed, formatType: 'FLAC' });
  ids.mp3 = await seed('releaseDigitalFormat', {
    releaseId: ids.listed,
    formatType: 'MP3_320KBPS',
    deletedAt: MARCH,
  });
  ids.second = await seed('releaseDigitalFormatFile', { formatId: ids.flac, trackNumber: 2 });
  ids.first = await seed('releaseDigitalFormatFile', { formatId: ids.flac, trackNumber: 1 });
  ids.url = await seed('url', { platform: 'BANDCAMP' });
  ids.link = await seed('releaseUrl', { releaseId: ids.listed, urlId: ids.url });
});

afterAll(async () => {
  await removeSeeded();
});

const idsOf = (rows: Array<{ id: string }> | undefined): string[] =>
  (rows ?? []).map(({ id }) => id);

/** The admin's read of a release that is stored. */
const wholeRelease = async (id: string): Promise<Release> => {
  const release = await ReleaseRepository.findById(id);
  if (!release) throw new Error(`No release has the id ${id}`);
  return release;
};

describe('ReleaseRepository reads by id (Docker Mongo contract)', () => {
  it('reads the admin’s whole graph, withdrawn formats and hidden artists included', async () => {
    const release = await ReleaseRepository.findById(ids.listed);

    expect({
      keys: keysOf(release ?? {}),
      images: idsOf(release?.images),
      credits: release?.artistReleases.map(({ artist, position }) => [
        position,
        artist.displayName,
      ]),
      formats: release?.digitalFormats.map(({ id, files }) => [id, idsOf(files)]),
      links: release?.releaseUrls.map(({ id, url }) => [id, url.id, url.platform]),
      missing: await ReleaseRepository.findById(missing),
    }).toEqual({
      keys: fieldsOf(RELEASE_FIELDS, RELEASE_RELATIONS),
      images: [ids.front, ids.back],
      credits: [
        [0, 'Lead'],
        [1, 'Hidden'],
      ],
      formats: [
        [ids.flac, [ids.first, ids.second]],
        [ids.mp3, []],
      ],
      links: [[ids.link, ids.url, 'BANDCAMP']],
      missing: null,
    });
  });

  it('carries every field of each related record', async () => {
    const { images, digitalFormats, releaseUrls, artistReleases } = await wholeRelease(ids.listed);
    const [image] = images;
    const [format] = digitalFormats;
    const [link] = releaseUrls;
    const [credit] = artistReleases;

    expect({
      image: keysOf(image),
      format: keysOf(format),
      file: keysOf(format.files[0]),
      link: keysOf(link),
      url: keysOf(link.url),
      credit: keysOf(credit),
    }).toEqual({
      image: fieldsOf(IMAGE_FIELDS),
      format: fieldsOf(FORMAT_FIELDS, ['files']),
      file: fieldsOf(FILE_FIELDS),
      link: ['id', 'releaseId', 'url', 'urlId'],
      url: fieldsOf(URL_FIELDS),
      credit: ['artist', 'artistId', 'id', 'position', 'releaseId'],
    });
    expect(keysOf(credit.artist)).toEqual(
      expect.arrayContaining(['bio', 'createdBy', 'deletedOn', 'isPseudonymous'])
    );
  });

  it('reads the public credits of a listed release only, in credit order', async () => {
    expect({
      listed: await ReleaseRepository.findPublishedCredits(ids.listed),
      draft: await ReleaseRepository.findPublishedCredits(ids.draft),
      deleted: await ReleaseRepository.findPublishedCredits(ids.deleted),
    }).toEqual({
      listed: {
        artistReleases: [
          { artist: { slug: `${prefix}lead`, publishedOn: JANUARY, deletedOn: null } },
          { artist: { slug: `${prefix}hidden`, publishedOn: null, deletedOn: null } },
        ],
      },
      draft: null,
      deleted: null,
    });
  });

  it('reads the same release by its id in capitals, relations and all', async () => {
    const capitals = ids.listed.toUpperCase();

    expect([
      await ReleaseRepository.findPublishedWithTracks(capitals, `${prefix}lead`),
      await ReleaseRepository.findPublishedCredits(capitals),
    ]).toEqual([
      await ReleaseRepository.findPublishedWithTracks(ids.listed),
      await ReleaseRepository.findPublishedCredits(ids.listed),
    ]);
    expect(await ReleaseRepository.findPublishedCredits(capitals)).not.toBeNull();
  });

  it('reads an artist’s listed releases newest first, each with its first cover', async () => {
    const covers = await ReleaseRepository.findPublishedByArtistWithCovers(ids.lead);

    expect(covers).toEqual([
      { id: ids.newer, title: expect.any(String), releasedOn: MARCH, coverUrl: null },
      { id: ids.listed, title: `${prefix}Listed`, releasedOn: JANUARY, coverUrl: 'front.webp' },
    ]);
  });

  it('finds a title whole, whatever the case, and by id listed or not', async () => {
    expect({
      byTitle: await ReleaseRepository.findByTitleInsensitive(`${prefix}LISTED`),
      part: await ReleaseRepository.findByTitleInsensitive(`${prefix}List`),
      listed: await ReleaseRepository.findPublishedTitleById(ids.listed),
      draftListed: await ReleaseRepository.findPublishedTitleById(ids.draft),
      draft: await ReleaseRepository.findTitleById(ids.draft),
      missing: await ReleaseRepository.findTitleById(missing),
      exists: await ReleaseRepository.existsById(ids.deleted),
      existsNot: await ReleaseRepository.existsById(missing),
    }).toEqual({
      byTitle: { id: ids.listed, title: `${prefix}Listed`, publishedAt: JANUARY, deletedOn: null },
      part: null,
      listed: { id: ids.listed, title: `${prefix}Listed` },
      draftListed: null,
      draft: { id: ids.draft, title: `${prefix}Draft` },
      missing: null,
      exists: true,
      existsNot: false,
    });
  });
});

describe('ReleaseRepository writes answer what they stored (Docker Mongo contract)', () => {
  it('answers a created and an updated release with the whole graph', async () => {
    const created = await ReleaseRepository.createWithCredits(
      { title: `${prefix}Created`, releasedOn: JANUARY, coverArt: 'c.webp', formats: ['DIGITAL'] },
      [ids.hidden, ids.lead]
    );
    await seed('image', { releaseId: created.id, src: 'one.webp' });
    const updated = await ReleaseRepository.updateWithCredits(created.id, { notes: ['n'] }, {});
    await deleteRows('artistRelease', { releaseId: created.id });
    await deleteRows('release', { id: created.id });

    expect({
      created: keysOf(created),
      defaults: [created.labels, created.publishedAt, created.suggestedPrice, created.images],
      credits: created.artistReleases.map(({ artistId }) => artistId),
      updated: [updated.notes, updated.images.map(({ src }) => src), updated.artistReleases.length],
    }).toEqual({
      created: fieldsOf(RELEASE_FIELDS, RELEASE_RELATIONS),
      defaults: [[], null, null, []],
      credits: [ids.hidden, ids.lead],
      updated: [['n'], ['one.webp'], 2],
    });
  });

  it('answers a partial update with the scalars alone, and refuses a missing release', async () => {
    const updated = await ReleaseRepository.updateData(ids.draft, { featuredDescription: 'new' });

    expect([
      keysOf(updated),
      updated.featuredDescription,
      updated.updatedAt > updated.createdAt,
    ]).toEqual([fieldsOf(RELEASE_FIELDS), 'new', true]);
    const refused = { code: 'NOT_FOUND' };
    await expect(ReleaseRepository.updateData(missing, { notes: [] })).rejects.toMatchObject(
      refused
    );
    await expect(
      ReleaseRepository.updateWithCredits(missing, { notes: [] }, {})
    ).rejects.toMatchObject(refused);
  });
});
