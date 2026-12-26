/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { itUndoesEach, type RollbackCase } from '@/test-utils/contract-db/failing-write';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { ImageRepository as TourImageRepository } from './image-repository';
import { TourDateImageRepository } from './tour-date-image-repository';
import { TourRepository } from './tour-repository';

// Contract: a tour write that fails at a late step leaves every row as it
// was, on a real MongoDB. Each case stores its own rows. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);

const FILE = {
  s3Key: `${prefix}image`,
  s3Url: `${prefix}image`,
  s3Bucket: 'bucket',
  fileName: 'a.jpg',
  fileSize: 10,
  mimeType: 'image/jpeg',
};

const CASES: RollbackCase[] = [
  {
    name: 'a tour image that fails once the tour is written',
    prepare: async () => {
      const tourId = await seed('tour');
      return {
        step: { model: 'tourImage', operation: 'create' },
        places: [
          { model: 'tour', match: { id: tourId } },
          { model: 'tourImage', match: { tourId } },
        ],
        write: () => TourImageRepository.createWithinCap({ tourId, ...FILE }, 9),
      };
    },
  },
  {
    name: 'a tour date image that fails once the date is written',
    prepare: async () => {
      const tourDateId = await seed('tourDate');
      return {
        step: { model: 'tourDateImage', operation: 'create' },
        places: [
          { model: 'tourDate', match: { id: tourDateId } },
          { model: 'tourDateImage', match: { tourDateId } },
        ],
        write: () => TourDateImageRepository.createWithinCap({ tourDateId, ...FILE }, 9),
      };
    },
  },
  {
    // The tour goes first and its images last: the write that fails has the others before it.
    name: 'a delete that fails at the tour’s images, its last write',
    prepare: async () => {
      const tourId = await seed('tour');
      const tourDateId = await seed('tourDate', { tourId });
      await seed('tourDateHeadliner', { tourDateId });
      await seed('tourDateImage', { tourDateId });
      await seed('tourImage', { tourId });
      return {
        step: { model: 'tourImage', operation: 'delete' },
        places: [
          { model: 'tour', match: { id: tourId } },
          { model: 'tourDate', match: { tourId } },
          { model: 'tourDateHeadliner', match: { tourDateId } },
          { model: 'tourDateImage', match: { tourDateId } },
          { model: 'tourImage', match: { tourId } },
        ],
        write: () => TourRepository.delete(tourId),
      };
    },
  },
];

afterAll(removeSeeded);

describe('a tour write that fails part-way (Docker Mongo contract)', () => {
  itUndoesEach(CASES);
});
