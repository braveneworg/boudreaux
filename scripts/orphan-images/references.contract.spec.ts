/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';

import { collectReferencedDirs } from './references';
import { openDatabase } from '../database/open-database';

const stamp = `orphans-${randomUUID().slice(0, 8)}`;
const database = openDatabase(requireContractDatabaseUrl());
const urlOf = (kind: string): string => `https://cdn.example.com/media/${kind}/${stamp}/cover.jpg`;

beforeAll(async () => {
  await database.create('release', {
    title: stamp,
    releasedOn: new Date('2024-01-01T00:00:00.000Z'),
    coverArt: urlOf('releases'),
  });
  await database.create('featuredArtist', { displayName: stamp, coverArt: urlOf('featured') });
  await database.create('image', { src: urlOf('images'), altText: stamp });
});

afterAll(async () => {
  await database.purge('release', { title: stamp });
  await database.purge('featuredArtist', { displayName: stamp });
  await database.purge('image', { altText: stamp });
  await database.close();
});

describe('collectReferencedDirs (Docker Mongo contract)', () => {
  it('holds the directory of every release cover, featured cover and image', async () => {
    const { referencedDirs } = await collectReferencedDirs(database);

    expect([...referencedDirs].filter((directory) => directory.includes(stamp)).sort()).toEqual([
      `media/featured/${stamp}/`,
      `media/images/${stamp}/`,
      `media/releases/${stamp}/`,
    ]);
  });
});
