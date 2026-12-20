/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { prisma } from '@/lib/prisma';

import { VenueRepository } from './venue-repository';

// Contract: a venue that a tour date still names cannot be deleted, and the
// refused delete leaves the venue, the date and its headliners as they were.
// A venue no tour date names is deleted. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const EVENING = new Date('2026-06-01T20:00:00.000Z');

const ids = { booked: '', free: '', tourDate: '', headliner: '' };

beforeAll(async () => {
  // Created one at a time: concurrent first creates race Prisma's read-back.
  const booked = await prisma.venue.create({ data: { name: `${prefix}booked`, city: 'Oakland' } });
  const free = await prisma.venue.create({ data: { name: `${prefix}free`, city: 'Oakland' } });
  const tour = await prisma.tour.create({ data: { title: `${prefix}tour` } });
  const tourDate = await prisma.tourDate.create({
    data: { tourId: tour.id, venueId: booked.id, startDate: EVENING, showStartTime: EVENING },
  });
  const headliner = await prisma.tourDateHeadliner.create({ data: { tourDateId: tourDate.id } });

  ids.booked = booked.id;
  ids.free = free.id;
  ids.tourDate = tourDate.id;
  ids.headliner = headliner.id;
});

afterAll(async () => {
  const ofThisRun = { tour: { title: { startsWith: prefix } } };
  await prisma.tourDateHeadliner.deleteMany({ where: { tourDate: ofThisRun } });
  await prisma.tourDate.deleteMany({ where: ofThisRun });
  await prisma.tour.deleteMany({ where: { title: { startsWith: prefix } } });
  await prisma.venue.deleteMany({ where: { name: { startsWith: prefix } } });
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
        prisma.venue.count({ where: { id: ids.booked } }),
        prisma.tourDate.count({ where: { id: ids.tourDate } }),
        prisma.tourDateHeadliner.count({ where: { id: ids.headliner } }),
      ])
    ).resolves.toEqual([1, 1, 1]);
  });

  it('deletes a venue no tour date names', async () => {
    await VenueRepository.delete(ids.free);

    await expect(prisma.venue.count({ where: { id: ids.free } })).resolves.toBe(0);
  });
});
