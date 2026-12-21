/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ensureModelCollections, modelCollectionNames } from './e2e-collections';
import { database } from './e2e-database';
import { seedBanners } from './seed/banners';
import { seedBioArtists } from './seed/bio-artists';
import { seedCatalogue } from './seed/catalogue';
import { seedFormats } from './seed/formats';
import { seedPublicPlaylist } from './seed/playlist';
import { seedRoster } from './seed/roster';
import { seedTours } from './seed/tours';
import { seedUsers } from './seed/users';
import { seedEnrichmentFixtures, seedReviewFixtures } from './seed/video-fixtures';
import { seedVideos } from './seed/videos';

import type { Connection } from 'mongoose';

/** Connect, which waits up to 30 s for the replica set to elect its primary. */
const connectToReplicaSet = async (): Promise<Connection> => {
  try {
    return await database.connection();
  } catch (cause) {
    throw new Error(
      'The end-to-end MongoDB did not answer. Start its container: pnpm run e2e:docker:up',
      { cause }
    );
  }
};

/**
 * Empty the end-to-end database and store the rows the specs read. Run
 * again, it leaves the same rows. `e2e-database.ts` refuses any database but
 * the Docker one, with no way around it.
 */
export const seedTestDatabase = async (): Promise<void> => {
  const connection = await connectToReplicaSet();

  // Every collection exists before any spec writes, so no transaction
  // races the write that would create one.
  await ensureModelCollections();
  for (const name of modelCollectionNames()) {
    await connection.collection(name).deleteMany({});
  }

  await seedUsers();
  const catalogue = await seedCatalogue();
  await seedBioArtists();
  await seedRoster(catalogue.artist.id);
  const files = await seedFormats(catalogue);
  await seedBanners();
  await seedTours(catalogue.artist.id);
  await seedVideos();
  await seedEnrichmentFixtures();
  await seedReviewFixtures();
  await seedPublicPlaylist(files);

  console.info('E2E test database seeded successfully.');
};
