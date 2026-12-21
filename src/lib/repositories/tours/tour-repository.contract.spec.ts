/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { countRows, deleteRows } from '@/test-utils/contract-db/contract-database';
import { fieldsOf, keysOf, undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { CREDIT_FIELDS } from '@/test-utils/contract-db/public-graph-fields';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { TourRepository } from './tour-repository';

// Contract: tours on a real MongoDB, as the admin reads and writes them:
// every date and headliner, whatever an artist's state. What the public may
// see of a tour is `public-tours.contract.spec.ts`'s. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const word = randomUUID();
const { seed, removeSeeded } = sampleSeeder(prefix);
const admin = new ObjectId().toHexString();
const missing = new ObjectId().toHexString();
const day = (n: number): Date => new Date(Date.UTC(2026, 0, n));
const ids: Record<string, string> = {};

const searched = async (search: string): Promise<string[]> =>
  (await TourRepository.findAll({ search })).map(({ id }) => id);

const requireStored = <T>(value: T | null): T => {
  if (value === null) throw new Error('Not stored');
  return value;
};

/** A stored tour matching no search but by the date it is given. */
const seedTourWithDate = async (
  createdAt: Date,
  venue: Record<string, string>,
  artist?: Record<string, unknown>
): Promise<string> => {
  const tourId = await seed('tour', { createdAt });
  const tourDateId = await seed('tourDate', { tourId, venueId: await seed('venue', venue) });
  if (artist) {
    await seed('tourDateHeadliner', { tourDateId, artistId: await seed('artist', artist) });
  }
  return tourId;
};

beforeAll(async () => {
  ids.whole = await seed('tour', { subtitle: `The ${word}`, createdAt: day(1) });
  ids.back = await seed('tourImage', { tourId: ids.whole, displayOrder: 1 });
  ids.front = await seed('tourImage', { tourId: ids.whole, displayOrder: 0 });
  ids.venue = await seed('venue', { name: `${prefix}venue` });
  const dateOn = (startDate: Date): Promise<string> =>
    seed('tourDate', { tourId: ids.whole, venueId: ids.venue, startDate });
  ids.later = await dateOn(day(9));
  ids.sooner = await dateOn(day(8));
  ids.hidden = await seed('artist', { displayName: 'Hidden' });
  ids.lead = await seed('artist', { displayName: 'Lead', publishedOn: day(1) });
  await seed('tourDateHeadliner', { tourDateId: ids.sooner, artistId: ids.hidden, sortOrder: 1 });
  await seed('tourDateHeadliner', { tourDateId: ids.sooner, artistId: ids.lead, sortOrder: 0 });
  await seed('tourDateHeadliner', { tourDateId: ids.sooner, artistId: undefined, sortOrder: 2 });

  ids.byTitle = await seed('tour', { title: `${prefix}${word.toUpperCase()}`, createdAt: day(5) });
  ids.byVenue = await seedTourWithDate(day(4), { city: `Port ${word}` });
  ids.byHeadliner = await seedTourWithDate(day(3), {}, { surname: word });
});

afterAll(async () => {
  await deleteRows('tour', { title: { startsWith: prefix } });
  await removeSeeded();
});

describe('TourRepository reads (Docker Mongo contract)', () => {
  it('reads a tour whole: images, dates and headliners each in order', async () => {
    const tour = requireStored(await TourRepository.findById(ids.whole));
    const [sooner, later] = tour.tourDates;

    expect({
      images: tour.images.map(({ id }) => id),
      dates: tour.tourDates.map(({ id }) => id),
      venue: sooner.venue.name,
      headliners: sooner.headliners.map(({ artist }) => artist && artist.displayName),
      later: later.headliners,
      undefinedPaths: undefinedPaths(tour),
    }).toEqual({
      images: [ids.front, ids.back],
      dates: [ids.sooner, ids.later],
      venue: `${prefix}venue`,
      headliners: ['Lead', 'Hidden', null],
      later: [],
      undefinedPaths: [],
    });
    expect(keysOf(requireStored(sooner.headliners[0].artist))).toEqual(fieldsOf(CREDIT_FIELDS));
  });

  it('answers null for an id that is not stored or not an id', async () => {
    expect([await TourRepository.findById(missing), await TourRepository.findById('nope')]).toEqual(
      [null, null]
    );
  });

  it('searches titles, venues and headliners, whoever they are, newest first', async () => {
    expect(await searched(word)).toEqual([ids.byTitle, ids.byVenue, ids.byHeadliner, ids.whole]);
    expect(await TourRepository.count({ search: word })).toBe(4);
  });

  it('pages by skip and take, or by page and limit', async () => {
    const page = async (params: object): Promise<string[]> =>
      (await TourRepository.findAll({ search: word, ...params })).map(({ id }) => id);

    expect([
      await page({ skip: 1, take: 2 }),
      await page({ page: 2, limit: 3 }),
      await page({ skip: 0, take: 1, page: 2, limit: 1 }),
      await page({ limit: 1 }),
    ]).toEqual([
      [ids.byVenue, ids.byHeadliner],
      [ids.whole],
      [ids.byTitle],
      [ids.byTitle, ids.byVenue, ids.byHeadliner, ids.whole],
    ]);
  });
});

describe('TourRepository writes (Docker Mongo contract)', () => {
  it('creates a tour, answering its scalars, unset ones as null', async () => {
    const created = await TourRepository.create({
      title: `${prefix}created`,
      subtitle: undefined,
      notes: null,
      createdBy: admin,
    });

    expect(created).toEqual({
      id: expect.any(String),
      title: `${prefix}created`,
      subtitle: null,
      subtitle2: null,
      description: null,
      notes: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      createdBy: admin,
      updatedBy: null,
    });
  });

  it('updates the fields given, stamps the admin, and answers the tour whole', async () => {
    const tourId = await seed('tour', { notes: 'kept', subtitle: 'gone' });
    const imageId = await seed('tourImage', { tourId });

    const updated = await TourRepository.update(
      tourId,
      { title: `${prefix}renamed`, notes: undefined, subtitle: null },
      admin
    );

    expect(updated).toMatchObject({
      title: `${prefix}renamed`,
      notes: 'kept',
      subtitle: null,
      updatedBy: admin,
      images: [{ id: imageId }],
      tourDates: [],
    });
    await expect(TourRepository.update(missing, {}, admin)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('deletes a tour with its dates, their headliners and every image, answering it', async () => {
    const tourId = await seed('tour');
    const tourDateId = await seed('tourDate', { tourId });
    await seed('tourDateHeadliner', { tourDateId, artistId: ids.lead });
    await seed('tourDateImage', { tourDateId });
    await seed('tourImage', { tourId });

    const deleted = await TourRepository.delete(tourId);

    expect([
      deleted.id,
      await countRows('tour', { id: tourId }),
      await countRows('tourDate', { tourId }),
      await countRows('tourDateHeadliner', { tourDateId }),
      await countRows('tourDateImage', { tourDateId }),
      await countRows('tourImage', { tourId }),
      await countRows('artist', { id: ids.lead }),
    ]).toEqual([tourId, 0, 0, 0, 0, 0, 1]);
    await expect(TourRepository.delete(tourId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
