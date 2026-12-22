/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows, findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistBioLinkRepository } from './artist-bio-link-repository';

// Contract: a bio link's roles change on a real MongoDB as the repository
// says: a new link goes after the artist's last, a URL already stored gains
// a role instead of a second row, and a link losing its last role goes.
// Each case has an artist of its own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

/** The artists of every case, so the links the repository stores go too. */
const artists: string[] = [];

const artistOfItsOwn = (): string => {
  const artistId = new ObjectId().toHexString();
  artists.push(artistId);
  return artistId;
};

const storedLinks = (
  artistId: string
): Promise<Array<{ url: string; sortOrder: number; reference: boolean | null }>> =>
  findRows('artistBioLink', { artistId }, ['url', 'sortOrder', 'reference'], 'sortOrder');

afterAll(async () => {
  await removeSeeded();
  await deleteRows('artistBioLink', { artistId: artists });
});

describe('ArtistBioLinkRepository (Docker Mongo contract)', () => {
  it('appends a new link after the artist’s highest sortOrder', async () => {
    const artistId = artistOfItsOwn();
    await seed('artistBioLink', { artistId, url: `${prefix}a`, sortOrder: 3 });
    await seed('artistBioLink', { artistId, url: `${prefix}b`, sortOrder: 7 });

    const created = await ArtistBioLinkRepository.create({
      artistId,
      label: 'Site',
      url: `${prefix}c`,
    });

    expect({ sortOrder: created.sortOrder, origin: created.origin }).toEqual({
      sortOrder: 8,
      origin: 'custom',
    });
  });

  it('flags a URL already stored instead of storing it twice', async () => {
    const artistId = artistOfItsOwn();
    await seed('artistBioLink', { artistId, url: `${prefix}d`, origin: 'generated' });

    const flagged = await ArtistBioLinkRepository.upsertImageSource(artistId, `${prefix}d`, 'd');

    expect({
      imageSource: flagged.imageSource,
      origin: flagged.origin,
      stored: (await storedLinks(artistId)).length,
    }).toEqual({ imageSource: true, origin: 'custom', stored: 1 });
  });

  it('deletes a link losing its only role and keeps one that still has another', async () => {
    const artistId = artistOfItsOwn();
    const imageOnly = await seed('artistBioLink', {
      artistId,
      url: `${prefix}e`,
      reference: false,
      imageSource: true,
      sortOrder: 0,
    });
    const both = await seed('artistBioLink', {
      artistId,
      url: `${prefix}f`,
      reference: true,
      imageSource: true,
      sortOrder: 1,
    });

    await ArtistBioLinkRepository.removeImageSource(artistId, imageOnly);
    await ArtistBioLinkRepository.removeImageSource(artistId, both);

    await expect(storedLinks(artistId)).resolves.toEqual([
      { url: `${prefix}f`, sortOrder: 1, reference: true },
    ]);
  });

  it('deletes a reference-only link, whose imageSource is null, and keeps an image source', async () => {
    const artistId = artistOfItsOwn();
    const referenceOnly = await seed('artistBioLink', {
      artistId,
      url: `${prefix}g`,
      reference: true,
      imageSource: null,
      sortOrder: 0,
    });
    const both = await seed('artistBioLink', {
      artistId,
      url: `${prefix}h`,
      reference: true,
      imageSource: true,
      sortOrder: 1,
    });

    await ArtistBioLinkRepository.removeReference(referenceOnly);
    await ArtistBioLinkRepository.removeReference(both);
    await ArtistBioLinkRepository.removeReference(new ObjectId().toHexString());

    await expect(storedLinks(artistId)).resolves.toEqual([
      { url: `${prefix}h`, sortOrder: 1, reference: false },
    ]);
  });

  it('throws NOT_FOUND when restoring a link no row has', async () => {
    await expect(
      ArtistBioLinkRepository.restoreReference(new ObjectId().toHexString())
    ).rejects.toMatchObject({ name: 'DataError', code: 'NOT_FOUND' });
  });
});
