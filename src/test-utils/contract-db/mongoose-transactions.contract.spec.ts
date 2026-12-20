/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ArtistBioImageRepository } from '@/lib/repositories/artist-bio-image-repository';

import { readRow } from './contract-database';
import { itUndoesEach, type RollbackCase } from './failing-write';
import { withFailingTransactionStep } from './library-transactions';
import { sampleSeeder } from './sample-rows';

// Contract: a failing step works on a write through Mongoose as it does on
// one through Prisma. The step's words map to the model calls that do them,
// the readers see what the open transaction has written, and only the first
// such call fails. The write is a display-image choice: it clears every
// position with updateMany, then sets each chosen one with updateOne, in one
// transaction. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const artistWithTwoImages = async (): Promise<[string, string, string]> => {
  const artistId = await seed('artist');
  return [
    artistId,
    await seed('artistBioImage', { artistId, displayOrder: 0 }),
    await seed('artistBioImage', { artistId, displayOrder: 1 }),
  ];
};

const CASES: RollbackCase[] = [
  {
    name: 'a Mongoose transaction that fails at its first updateOne',
    prepare: async () => {
      const [artistId, first, second] = await artistWithTwoImages();
      return {
        step: { model: 'artistBioImage', operation: 'update' },
        places: [{ model: 'artistBioImage', match: { artistId } }],
        write: () => ArtistBioImageRepository.setDisplayOrder(artistId, [second, first]),
      };
    },
  },
];

afterAll(removeSeeded);

describe('a failing step on a Mongoose write (Docker Mongo contract)', () => {
  itUndoesEach(CASES);

  it('fails only the first call, so a retry goes through', async () => {
    const [artistId, first, second] = await artistWithTwoImages();
    const step = {
      model: 'artistBioImage' as const,
      operation: 'update' as const,
      error: new Error('the step fails'),
      beforeFailing: async () => {},
    };

    const failure = await withFailingTransactionStep(step, async () => {
      const failed = await ArtistBioImageRepository.setDisplayOrder(artistId, [
        second,
        first,
      ]).catch((error: unknown) => error);
      await ArtistBioImageRepository.setDisplayOrder(artistId, [second, first]);
      return failed;
    });

    expect({
      failed: failure instanceof Error,
      positions: [
        (await readRow('artistBioImage', second, ['displayOrder'])).displayOrder,
        (await readRow('artistBioImage', first, ['displayOrder'])).displayOrder,
      ],
    }).toEqual({ failed: true, positions: [0, 1] });
  });
});
