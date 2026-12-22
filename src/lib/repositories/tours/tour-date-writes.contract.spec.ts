/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { countRows, deleteRows, findRows } from '@/test-utils/contract-db/contract-database';
import { undefinedPaths } from '@/test-utils/contract-db/graph-shape';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { TourDateRepository, type TourDateCreateData } from './tour-date-repository';

// Contract: the writes of tour dates and their headliners on a real MongoDB.
// Each test stores rows of its own, under a tour of its own. The reads are
// `tour-date-reads.contract.spec.ts`'s. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const missing = new ObjectId().toHexString();
const day = (n: number): Date => new Date(Date.UTC(2098, 0, n));
const PAST = new Date('2020-01-01T00:00:00.000Z');
const ids: Record<string, string> = {};

/** A tour of its own with one stored date, headlined by `lead`. */
const seedDate = async (): Promise<Record<'tourId' | 'dateId' | 'headlinerId', string>> => {
  const tourId = await seed('tour');
  const dateId = await seed('tourDate', {
    tourId,
    venueId: ids.venue,
    startDate: day(9),
    notes: 'kept',
    ticketsUrl: 'https://example.com',
  });
  const headlinerId = await seed('tourDateHeadliner', { tourDateId: dateId, artistId: ids.lead });
  return { tourId, dateId, headlinerId };
};

const headlinersOf = async (tourDateId: string): Promise<unknown[]> =>
  (await findRows('tourDateHeadliner', { tourDateId }, ['artistId', 'sortOrder'], 'sortOrder')).map(
    ({ artistId, sortOrder }) => [artistId, sortOrder]
  );

beforeAll(async () => {
  ids.venue = await seed('venue');
  ids.otherVenue = await seed('venue');
  ids.lead = await seed('artist', { displayName: 'Lead', publishedOn: PAST });
  ids.hidden = await seed('artist', { displayName: 'Hidden' });
});

afterAll(async () => {
  const dates = await findRows('tourDate', { ticketPrices: prefix }, ['id']);
  const dateIds = dates.map(({ id }) => id);
  await deleteRows('tourDateHeadliner', { tourDateId: dateIds });
  await deleteRows('tourDate', { id: dateIds });
  await removeSeeded();
});

describe('TourDateRepository writes (Docker Mongo contract)', () => {
  const details = (): Omit<TourDateCreateData, 'tourId' | 'headlinerIds'> => ({
    startDate: day(3),
    showStartTime: day(3),
    venueId: ids.venue,
    ticketPrices: prefix,
  });

  it('creates a date with its headliners in the order given, answering its scalars', async () => {
    const tourId = await seed('tour');
    const created = await TourDateRepository.create({
      ...details(),
      tourId,
      endDate: null,
      utcOffset: -420,
      headlinerIds: [ids.hidden, ids.lead],
    });

    expect([created.tourId, created.venueId, created.utcOffset, created.endDate]).toEqual([
      tourId,
      ids.venue,
      -420,
      null,
    ]);
    expect([undefinedPaths(created), 'headliners' in created]).toEqual([[], false]);
    expect(await headlinersOf(created.id)).toEqual([
      [ids.hidden, 0],
      [ids.lead, 1],
    ]);
  });

  it('refuses a date on a tour or at a venue that is not stored', async () => {
    const tourId = await seed('tour');
    const refused = { code: 'NOT_FOUND' };

    await expect(
      TourDateRepository.create({ ...details(), tourId: missing, headlinerIds: [] })
    ).rejects.toMatchObject(refused);
    await expect(
      TourDateRepository.create({ ...details(), tourId, venueId: missing, headlinerIds: [] })
    ).rejects.toMatchObject(refused);
    expect(await countRows('tourDate', { tourId: [tourId, missing] })).toBe(0);
  });

  it('updates the fields given; a null or empty date or text leaves the field as it was', async () => {
    const { dateId } = await seedDate();
    const updated = await TourDateRepository.update(dateId, {
      startDate: day(4),
      showStartTime: null,
      notes: null,
      ticketsUrl: '',
      timeZone: 'America/Los_Angeles',
      utcOffset: null,
      venueId: ids.otherVenue,
    });

    expect([
      updated.startDate,
      updated.showStartTime instanceof Date,
      updated.notes,
      updated.ticketsUrl,
      updated.timeZone,
      updated.utcOffset,
      updated.venue.id,
      updated.headliners.map(({ artistId }) => artistId),
    ]).toEqual([
      day(4),
      true,
      'kept',
      'https://example.com',
      'America/Los_Angeles',
      null,
      ids.otherVenue,
      [ids.lead],
    ]);
  });

  it('replaces the headliners when a list is given, and clears them for an empty one', async () => {
    const { dateId } = await seedDate();

    const replaced = await TourDateRepository.update(dateId, { headlinerIds: [ids.hidden] });
    const cleared = await TourDateRepository.update(dateId, { headlinerIds: [] });

    expect([replaced.headliners.map(({ artistId }) => artistId), cleared.headliners]).toEqual([
      [ids.hidden],
      [],
    ]);
  });

  it('refuses an update of a date, or to a venue, that is not stored', async () => {
    const { dateId } = await seedDate();
    const refused = { code: 'NOT_FOUND' };

    await expect(TourDateRepository.update(missing, { notes: 'x' })).rejects.toMatchObject(refused);
    await expect(TourDateRepository.update(dateId, { venueId: missing })).rejects.toMatchObject(
      refused
    );
  });

  it('sets a headliner’s time, by row or by date and artist', async () => {
    const { dateId, headlinerId } = await seedDate();
    const timeOf = async (): Promise<Date | null | undefined> =>
      (await findRows('tourDateHeadliner', { id: headlinerId }, ['setTime']))[0]?.setTime;

    await TourDateRepository.updateHeadlinerSetTime(headlinerId, day(5));
    const byRow = await timeOf();
    const byPair = await TourDateRepository.updateHeadlinerSetTimeByTourDateAndArtist(
      dateId,
      ids.lead,
      null
    );
    const again = await TourDateRepository.updateHeadlinerSetTimeByTourDateAndArtist(
      dateId,
      ids.lead,
      null
    );
    const none = await TourDateRepository.updateHeadlinerSetTimeByTourDateAndArtist(
      dateId,
      ids.hidden,
      day(6)
    );

    expect([byRow, byPair, again, await timeOf(), none]).toEqual([day(5), true, true, null, false]);
    await expect(TourDateRepository.updateHeadlinerSetTime(missing, null)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('removes a headliner, by row or by date and artist, and keeps the artist', async () => {
    const { dateId, headlinerId } = await seedDate();
    await seed('tourDateHeadliner', { tourDateId: dateId, artistId: ids.hidden, sortOrder: 1 });

    await TourDateRepository.removeHeadliner(headlinerId);
    const removed = [
      await TourDateRepository.removeHeadlinerByTourDateAndArtist(dateId, ids.hidden),
      await TourDateRepository.removeHeadlinerByTourDateAndArtist(dateId, ids.hidden),
    ];

    expect([removed, await headlinersOf(dateId)]).toEqual([[true, false], []]);
    expect(await countRows('artist', { id: [ids.lead, ids.hidden] })).toBe(2);
    await expect(TourDateRepository.removeHeadliner(headlinerId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('reorders headliners to the order given', async () => {
    const { dateId, headlinerId } = await seedDate();
    const second = await seed('tourDateHeadliner', {
      tourDateId: dateId,
      artistId: ids.hidden,
      sortOrder: 1,
    });

    await TourDateRepository.reorderHeadliners(dateId, [second, headlinerId]);

    expect(await headlinersOf(dateId)).toEqual([
      [ids.hidden, 0],
      [ids.lead, 1],
    ]);
  });

  it('deletes a date with its headliners and images, answering it', async () => {
    const { dateId } = await seedDate();
    await seed('tourDateImage', { tourDateId: dateId });

    const deleted = await TourDateRepository.delete(dateId);

    expect([
      deleted.id,
      await countRows('tourDate', { id: dateId }),
      await countRows('tourDateHeadliner', { tourDateId: dateId }),
      await countRows('tourDateImage', { tourDateId: dateId }),
    ]).toEqual([dateId, 0, 0, 0]);
    await expect(TourDateRepository.delete(dateId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
