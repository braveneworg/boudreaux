/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { findRows } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ArtistBioImageRepository } from './artist-bio-image-repository';
import { ImageRepository } from './image-repository';
import { PlaylistRepository } from './playlist-repository';
import { ImageRepository as TourImageRepository } from './tours/image-repository';
import { TourDateImageRepository } from './tours/tour-date-image-repository';
import { TourDateRepository } from './tours/tour-date-repository';

// Contract: a new order is stored whole or not at all, on a real MongoDB. Each
// of these writes one row per position, so an id that names no row fails it
// after the positions before it are written. Each case stores its own rows.
// Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const ABSENT = '507f1f77bcf86cd799439099';

const byDisplayOrder = (ids: string[]): Array<{ id: string; displayOrder: number }> =>
  ids.map((id, displayOrder) => ({ id, displayOrder }));

interface Case {
  name: string;
  /** Store the row at a position under a parent. */
  seedAt: (parentId: string, position: number) => Promise<string>;
  /** The rows under a parent, in their stored order. */
  stored: (parentId: string) => Promise<Array<{ id: string }>>;
  reorder: (parentId: string, ids: string[]) => Promise<unknown>;
}

const CASES: Case[] = [
  {
    name: 'a release’s images',
    seedAt: (releaseId, sortOrder) => seed('image', { releaseId, sortOrder }),
    stored: (releaseId) => findRows('image', { releaseId }, ['id', 'sortOrder'], 'sortOrder'),
    reorder: (_releaseId, ids) => ImageRepository.reorder(ids),
  },
  {
    name: 'an artist’s display images',
    seedAt: (artistId, displayOrder) => seed('artistBioImage', { artistId, displayOrder }),
    stored: (artistId) =>
      findRows('artistBioImage', { artistId }, ['id', 'displayOrder', 'origin'], 'displayOrder'),
    reorder: (artistId, ids) => ArtistBioImageRepository.setDisplayOrder(artistId, ids),
  },
  {
    name: 'a playlist’s items',
    seedAt: (playlistId, sortOrder) => seed('playlistItem', { playlistId, sortOrder }),
    stored: (playlistId) =>
      findRows('playlistItem', { playlistId }, ['id', 'sortOrder'], 'sortOrder'),
    reorder: (playlistId, ids) => PlaylistRepository.reorderItems(playlistId, ids),
  },
  {
    name: 'a tour’s images',
    seedAt: (tourId, displayOrder) => seed('tourImage', { tourId, displayOrder }),
    stored: (tourId) => findRows('tourImage', { tourId }, ['id', 'displayOrder'], 'displayOrder'),
    reorder: (_tourId, ids) => TourImageRepository.reorderImages(byDisplayOrder(ids)),
  },
  {
    name: 'a tour date’s images',
    seedAt: (tourDateId, displayOrder) => seed('tourDateImage', { tourDateId, displayOrder }),
    stored: (tourDateId) =>
      findRows('tourDateImage', { tourDateId }, ['id', 'displayOrder'], 'displayOrder'),
    reorder: (_tourDateId, ids) => TourDateImageRepository.reorderImages(byDisplayOrder(ids)),
  },
  {
    name: 'a tour date’s headliners',
    seedAt: (tourDateId, sortOrder) => seed('tourDateHeadliner', { tourDateId, sortOrder }),
    stored: (tourDateId) =>
      findRows('tourDateHeadliner', { tourDateId }, ['id', 'sortOrder'], 'sortOrder'),
    reorder: (tourDateId, ids) => TourDateRepository.reorderHeadliners(tourDateId, ids),
  },
];

/** Three rows under a parent of their own, and their ids in order. */
const seedThree = async ({ seedAt }: Case): Promise<{ parentId: string; ids: string[] }> => {
  const parentId = new ObjectId().toHexString();
  const ids = [await seedAt(parentId, 0), await seedAt(parentId, 1), await seedAt(parentId, 2)];
  return { parentId, ids };
};

afterAll(removeSeeded);

describe('a new order (Docker Mongo contract)', () => {
  it.each(CASES)('is stored: $name', async (kind) => {
    const { parentId, ids } = await seedThree(kind);

    await kind.reorder(parentId, ids.toReversed());

    const stored = await kind.stored(parentId);
    expect(stored.map(({ id }) => id)).toEqual(ids.toReversed());
  });

  it.each(CASES)('changes nothing when its last id names no row: $name', async (kind) => {
    const { parentId, ids } = await seedThree(kind);
    const before = await kind.stored(parentId);

    await expect(kind.reorder(parentId, [...ids.toReversed(), ABSENT])).rejects.toMatchObject({
      name: 'DataError',
      code: 'NOT_FOUND',
    });

    await expect(kind.stored(parentId)).resolves.toEqual(before);
  });
});
