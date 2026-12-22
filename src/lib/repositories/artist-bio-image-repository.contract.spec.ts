/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistBioImageRepository } from './artist-bio-image-repository';

// Contract: an artist's bio image pool on a real MongoDB. New rows go after
// the artist's last, in the order given; the pool's reads see only that
// artist's rows; a delete answers the URLs to clean up; and an id no row has
// is NOT_FOUND for every single-row write. Each case has an artist of its
// own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const artists: string[] = [];
const NOT_FOUND = { name: 'DataError', code: 'NOT_FOUND' };

const artistOfItsOwn = async (publishedOn?: Date): Promise<string> => {
  const artistId = await seed('artist', { featuredArtistId: undefined, publishedOn });
  artists.push(artistId);
  return artistId;
};

/** A pool row of the artist; the sample's face score is dropped. */
const image = (artistId: string, fields: Record<string, unknown> = {}): Promise<string> =>
  seed('artistBioImage', { artistId, faceScore: undefined, width: undefined, ...fields });

const url = (name: string): string => `${prefix}${name}`;

afterAll(async () => {
  await deleteRows('artistBioImage', { artistId: artists });
  await removeSeeded();
});

describe('ArtistBioImageRepository (Docker Mongo contract)', () => {
  it('appends a created row after the highest sortOrder, as a custom row', async () => {
    const artistId = await artistOfItsOwn();
    await image(artistId, { url: url('a'), sortOrder: 4 });
    await image(artistId, { url: url('a-low'), sortOrder: 2 });

    const created = await ArtistBioImageRepository.create({ artistId, url: url('b') });

    expect([created.sortOrder, created.origin, created.isPrimary]).toEqual([5, 'custom', false]);
  });

  it('appends a batch after the highest sortOrder, in the order given', async () => {
    const artistId = await artistOfItsOwn();
    await image(artistId, { url: url('c'), sortOrder: 1 });
    await image(artistId, { url: url('c-low'), sortOrder: 0 });

    const count = await ArtistBioImageRepository.createMany([
      { artistId, url: url('d'), origin: 'linked' },
      { artistId, url: url('e'), origin: 'linked', contentHash: 'h' },
    ]);

    const pool = await ArtistBioImageRepository.findManyByArtist(artistId);
    expect({
      count,
      pool: pool.map(({ url: stored, sortOrder, contentHash }) => [stored, sortOrder, contentHash]),
    }).toEqual({
      count: 2,
      pool: [
        [url('c-low'), 0, null],
        [url('c'), 1, null],
        [url('d'), 2, null],
        [url('e'), 3, 'h'],
      ],
    });
  });

  it('reads the pool’s URLs, fingerprints and custom rows for that artist only', async () => {
    const artistId = await artistOfItsOwn();
    const other = await artistOfItsOwn();
    await image(artistId, {
      url: url('f'),
      originalUrl: url('f-src'),
      origin: 'custom',
      sortOrder: 2,
    });
    await image(artistId, { url: url('g'), origin: 'custom', sortOrder: 1, perceptualHash: 'p' });
    await image(artistId, { url: url('h'), origin: 'linked', contentHash: 'c' });
    await image(other, { url: url('i'), origin: 'custom', contentHash: 'x' });

    expect({
      urls: [...(await ArtistBioImageRepository.findExistingUrls(artistId))].sort(),
      prints: await ArtistBioImageRepository.findFingerprints(artistId, ['linked']),
      custom: await ArtistBioImageRepository.findCustomUrls(artistId),
      rehost: (await ArtistBioImageRepository.findForRehost(artistId)).length,
    }).toEqual({
      urls: [url('f'), url('f-src'), url('g'), url('h')].sort(),
      prints: [{ url: url('h'), contentHash: 'c', perceptualHash: null }],
      custom: [url('g'), url('f')],
      rehost: 3,
    });
  });

  it('reads a row’s display state with its artist’s publication, and null for no row', async () => {
    const publishedOn = new Date('2026-01-01T00:00:00.000Z');
    const artistId = await artistOfItsOwn(publishedOn);
    const imageId = await image(artistId, { displayOrder: 0 });

    expect([
      await ArtistBioImageRepository.findDisplayState(imageId),
      await ArtistBioImageRepository.findDisplayState(new ObjectId().toHexString()),
    ]).toEqual([{ artistId, displayOrder: 0, artist: { publishedOn } }, null]);
  });

  it('reads the eligibility of the given rows that belong to the artist', async () => {
    const artistId = await artistOfItsOwn();
    const own = await image(artistId, { alt: 'Live', origin: 'linked' });
    const foreign = await image(await artistOfItsOwn());

    expect(await ArtistBioImageRepository.findManyByIds(artistId, [own, foreign])).toEqual([
      { id: own, alt: 'Live', origin: 'linked' },
    ]);
  });

  it('deletes a row and answers its URLs', async () => {
    const artistId = await artistOfItsOwn();
    const imageId = await image(artistId, { url: url('j'), thumbnailUrl: url('j-thumb') });

    expect({
      removed: await ArtistBioImageRepository.delete(imageId),
      left: await ArtistBioImageRepository.findManyByArtist(artistId),
    }).toEqual({ removed: { url: url('j'), thumbnailUrl: url('j-thumb') }, left: [] });
  });

  it('sets a row’s URL, attribution and alt, and counts the chosen rows', async () => {
    const artistId = await artistOfItsOwn();
    const imageId = await image(artistId, { alt: 'Old', displayOrder: 0 });
    await image(artistId, { displayOrder: null });

    await ArtistBioImageRepository.updateUrl(imageId, url('k'));
    await ArtistBioImageRepository.updateAttribution(imageId, 'By someone');
    await ArtistBioImageRepository.updateAlt(imageId, null);

    const [row] = await ArtistBioImageRepository.findManyByIds(artistId, [imageId]);
    const pool = await ArtistBioImageRepository.findManyByArtist(artistId);
    expect({
      row,
      stored: pool.filter(({ id }) => id === imageId).map((one) => [one.url, one.attribution]),
      chosen: await ArtistBioImageRepository.countChosen(artistId),
    }).toEqual({
      row: { id: imageId, alt: null, origin: null },
      stored: [[url('k'), 'By someone']],
      chosen: 1,
    });
  });

  it('throws NOT_FOUND for a single-row write to an id no row has', async () => {
    const missing = new ObjectId().toHexString();

    await expect(ArtistBioImageRepository.delete(missing)).rejects.toMatchObject(NOT_FOUND);
    await expect(ArtistBioImageRepository.updateUrl(missing, 'x')).rejects.toMatchObject(NOT_FOUND);
    await expect(ArtistBioImageRepository.updateAttribution(missing, 'x')).rejects.toMatchObject(
      NOT_FOUND
    );
    await expect(ArtistBioImageRepository.updateAlt(missing, 'x')).rejects.toMatchObject(NOT_FOUND);
  });
});
