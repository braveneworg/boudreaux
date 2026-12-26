/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { modelNameOf } from '@fakefour/data-models';

import { countRows, requireContractDatabaseUrl } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { openDatabase } from './open-database';

import type { ClientSession } from 'mongoose';

// Contract: a purge runs in no transaction, the record first and what points
// at it by its link, so a row the application's background work stores while
// it runs goes with the rest. A purge in a transaction, or one that removed
// the rows by the ids it had read, would leave that row pointing at nothing.
// Runs only under `pnpm run test:db`.

const { seed, removeSeeded } = sampleSeeder(`__contract:${randomUUID()}:`);
const database = openDatabase(requireContractDatabaseUrl());

afterAll(async () => {
  await removeSeeded();
  await database.close();
});

describe('a purge (Docker Mongo contract)', () => {
  it('takes a row stored after it began', async () => {
    const tourId = await seed('tour');
    const tours = (await database.connection()).model(modelNameOf('tour'));
    const realDelete = tours.deleteMany.bind(tours);
    let lateImage = '';
    const placed = vi.spyOn(tours, 'deleteMany').mockImplementationOnce((filter) => {
      const sent = realDelete(filter);
      // The image is stored once the rules are read, as the purge's first write is sent.
      const storing = seed('tourImage', { tourId }).then((id) => {
        lateImage = id;
      });
      const delayed = {
        session: (session: ClientSession | null) => storing.then(() => sent.session(session)),
      };
      // Safe: the purge asks the query for its session and awaits that, no more.
      return delayed as unknown as ReturnType<typeof tours.deleteMany>;
    });

    try {
      await database.purge('tour', { _id: tourId });
    } finally {
      placed.mockRestore();
    }

    expect({
      storedLate: lateImage !== '',
      toursLeft: await countRows('tour', { id: tourId }),
      imagesLeft: await countRows('tourImage', { tourId }),
    }).toEqual({ storedLate: true, toursLeft: 0, imagesLeft: 0 });
  });
});
