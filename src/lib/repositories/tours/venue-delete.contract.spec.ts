/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { countRows, deleteRows, insertRow } from '@/test-utils/contract-db/contract-database';

import { VenueRepository } from './venue-repository';

// Contract: a venue that a tour date still names cannot be deleted, and the
// refused delete leaves the venue, the date and its headliners as they were.
// A venue no tour date names is deleted. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const EVENING = new Date('2026-06-01T20:00:00.000Z');

const ids = { booked: '', free: '', tourDate: '', headliner: '' };

beforeAll(async () => {
  ids.booked = await insertRow('venue', { name: `${prefix}booked`, city: 'Oakland' });
  ids.free = await insertRow('venue', { name: `${prefix}free`, city: 'Oakland' });
  const tourId = await insertRow('tour', { title: `${prefix}tour` });
  ids.tourDate = await insertRow('tourDate', {
    tourId,
    venueId: ids.booked,
    startDate: EVENING,
    showStartTime: EVENING,
  });
  ids.headliner = await insertRow('tourDateHeadliner', { tourDateId: ids.tourDate });
});

afterAll(async () => {
  await deleteRows('tourDateHeadliner', { tourDateId: ids.tourDate });
  await deleteRows('tourDate', { id: ids.tourDate });
  await deleteRows('tour', { title: { startsWith: prefix } });
  await deleteRows('venue', { name: { startsWith: prefix } });
});

describe('VenueRepository.delete on MongoDB', () => {
  it('refuses a venue a tour date names', async () => {
    await expect(VenueRepository.delete(ids.booked)).rejects.toMatchObject({
      name: 'DataError',
      code: 'VALIDATION',
    });
  });

  it('keeps the venue, the date and its headliners when it refuses', async () => {
    await VenueRepository.delete(ids.booked).catch(() => undefined);

    await expect(
      Promise.all([
        countRows('venue', { id: ids.booked }),
        countRows('tourDate', { id: ids.tourDate }),
        countRows('tourDateHeadliner', { id: ids.headliner }),
      ])
    ).resolves.toEqual([1, 1, 1]);
  });

  it('deletes a venue no tour date names', async () => {
    await VenueRepository.delete(ids.free);

    await expect(countRows('venue', { id: ids.free })).resolves.toBe(0);
  });
});
