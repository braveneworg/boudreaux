/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { fieldsOf, keysOf, undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { CREDIT_FIELDS } from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { TourDateRepository } from './tour-date-repository';

// Contract: tour dates on a real MongoDB, as the admin screens read them:
// each with its tour, its venue and its headliners in order, whatever an
// artist's state. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const missing = new ObjectId().toHexString();
const day = (n: number): Date => new Date(Date.UTC(2098, 0, n));
const PAST = new Date('2020-01-01T00:00:00.000Z');
const ids: Record<string, string> = {};

beforeAll(async () => {
  ids.venue = await seed('venue', { name: `${prefix}venue` });
  ids.otherVenue = await seed('venue', { name: `${prefix}other` });
  ids.lead = await seed('artist', { displayName: 'Lead', publishedOn: PAST });
  ids.hidden = await seed('artist', { displayName: 'Hidden' });
  ids.tour = await seed('tour', { title: `${prefix}tour` });
  ids.later = await seed('tourDate', {
    tourId: ids.tour,
    venueId: ids.venue,
    startDate: day(2),
  });
  ids.sooner = await seed('tourDate', {
    tourId: ids.tour,
    venueId: ids.otherVenue,
    startDate: day(1),
  });
  ids.past = await seed('tourDate', { tourId: ids.tour, venueId: ids.venue, startDate: PAST });
  // Stored out of order: `sortOrder` decides.
  await seed('tourDateHeadliner', { tourDateId: ids.later, artistId: undefined, sortOrder: 2 });
  await seed('tourDateHeadliner', { tourDateId: ids.later, artistId: ids.hidden, sortOrder: 1 });
  await seed('tourDateHeadliner', { tourDateId: ids.later, artistId: ids.lead, sortOrder: 0 });
});

afterAll(removeSeeded);

describe('TourDateRepository reads (Docker Mongo contract)', () => {
  it('lists a tour’s dates soonest first, and counts them', async () => {
    const dates = await TourDateRepository.findByTourId(ids.tour);

    expect(dates.map(({ id, venue }) => [id, venue.id])).toEqual([
      [ids.past, ids.venue],
      [ids.sooner, ids.otherVenue],
      [ids.later, ids.venue],
    ]);
    expect(await TourDateRepository.countByTourId(ids.tour)).toBe(3);
    expect(undefinedPaths(dates)).toEqual([]);
  });

  it('reads a date whole: its tour, and every headliner in order, artist or none', async () => {
    const date = await TourDateRepository.findById(ids.later);

    expect([date?.tour.title, date?.headliners.map(({ artist }) => artist?.displayName)]).toEqual([
      `${prefix}tour`,
      ['Lead', 'Hidden', undefined],
    ]);
    expect(date?.headliners[2]).toMatchObject({ artistId: null, artist: null });
    expect([keysOf(date?.headliners[0] ?? {}), keysOf(date?.headliners[0]?.artist ?? {})]).toEqual([
      fieldsOf(['id', 'tourDateId', 'artistId', 'sortOrder', 'setTime', 'createdAt', 'artist']),
      fieldsOf(CREDIT_FIELDS),
    ]);
  });

  it('answers nothing for an id that is not stored or not an id', async () => {
    expect([
      await TourDateRepository.findById(missing),
      await TourDateRepository.findById('nope'),
      await TourDateRepository.findByTourId('nope'),
      await TourDateRepository.countByTourId('nope'),
    ]).toEqual([null, null, [], 0]);
  });

  // Other specs store future dates at the same time, each with its tour and venue.
  it('lists and counts the dates from now on, soonest first, at most as many as asked', async () => {
    const upcoming = (await TourDateRepository.findUpcoming()).map(({ id }) => id);

    expect(upcoming.filter((id) => [ids.past, ids.sooner, ids.later].includes(id))).toEqual([
      ids.sooner,
      ids.later,
    ]);
    expect(await TourDateRepository.findUpcoming(1)).toHaveLength(1);
    expect(await TourDateRepository.countUpcoming()).toBeGreaterThanOrEqual(2);
  });
});
