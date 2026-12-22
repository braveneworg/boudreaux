/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import type { TourWithRelations } from '@/lib/types/tours';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { TourRepository } from './tour-repository';

// Contract: what the public sees of a tour, on a real MongoDB (ADR-0015). A
// date shows when it names no artist or at least one public artist; a tour,
// when it has no dates or a date that shows. Only public headliners are
// named, and a search matches nothing hidden. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const word = randomUUID();
const { seed, removeSeeded } = sampleSeeder(prefix);
const day = (n: number): Date => new Date(Date.UTC(2026, 0, n));
const PUBLIC = { publishedOn: day(1) };
const HIDDEN_WORD = `hidden${word}`;
const VENUE_WORD = `venue${word}`;
const HIDDEN_VENUE_WORD = `secret${word}`;
const LEAD_WORD = `lead${word}`;
const artist: Record<string, string> = {};
const tour: Record<string, string> = {};
const date: Record<string, string> = {};
let created = 0;

/** Tours are created a day apart, so the newest is the last one stored here. */
const seedTour = async (label: string): Promise<string> =>
  seed('tour', { title: `${word} ${label}`, createdAt: day((created += 1)) });

/** A date headlined by `artistIds` in order; null and undefined name no artist, stored and absent. */
const seedDate = async (
  tourId: string,
  startDate: Date,
  artistIds: Array<string | null | undefined>,
  venueName = 'Hall'
): Promise<string> => {
  const venueId = await seed('venue', { name: venueName });
  const tourDateId = await seed('tourDate', { tourId, venueId, startDate });
  for (const [sortOrder, artistId] of artistIds.entries()) {
    await seed('tourDateHeadliner', { tourDateId, artistId, sortOrder });
  }
  return tourDateId;
};

const idsOf = (tours: TourWithRelations[]): string[] => tours.map(({ id }) => id);
const find = (search: string): Promise<TourWithRelations[]> =>
  TourRepository.findAllPublic({ search });

beforeAll(async () => {
  artist.lead = await seed('artist', { ...PUBLIC, displayName: LEAD_WORD });
  artist.draft = await seed('artist', { displayName: HIDDEN_WORD });
  artist.deleted = await seed('artist', { ...PUBLIC, deletedOn: day(2), surname: HIDDEN_WORD });

  tour.undated = await seedTour('undated');
  tour.unannounced = await seedTour('unannounced');
  date.bare = await seedDate(tour.unannounced, day(1), []);
  date.toBeNamed = await seedDate(tour.unannounced, day(2), [undefined]);
  date.stillToBeNamed = await seedDate(tour.unannounced, day(3), [null]);
  tour.unnamed = await seedTour('unnamed');
  await seedDate(tour.unnamed, day(1), [undefined, null]);
  tour.hidden = await seedTour('hidden');
  await seedDate(tour.hidden, day(1), [artist.draft]);
  await seedDate(tour.hidden, day(2), [artist.deleted, undefined, null]);
  tour.mixed = await seedTour('mixed');
  date.hidden = await seedDate(tour.mixed, day(1), [artist.draft], HIDDEN_VENUE_WORD);
  date.shown = await seedDate(
    tour.mixed,
    day(2),
    [artist.draft, artist.lead, undefined],
    VENUE_WORD
  );
});

afterAll(removeSeeded);

describe('public tours (Docker Mongo contract)', () => {
  it('lists the tours with no dates or a date that shows, newest first, by page', async () => {
    const shown = [tour.mixed, tour.unnamed, tour.unannounced, tour.undated];

    expect([
      idsOf(await find(word)),
      idsOf(await TourRepository.findAllPublic({ search: word, skip: 1, take: 1 })),
    ]).toEqual([shown, [tour.unnamed]]);
  });

  it('lists the same tours without a search', async () => {
    const seeded = Object.values(tour);
    const listed = idsOf(await TourRepository.findAllPublic()).filter((id) => seeded.includes(id));

    expect(listed).toEqual([tour.mixed, tour.unnamed, tour.unannounced, tour.undated]);
  });

  it('carries only the dates that show, naming only public headliners', async () => {
    const [mixed] = await find(`${word} mixed`);
    const unannounced = await TourRepository.findPublicById(tour.unannounced);

    expect([
      mixed.tourDates.map(({ id, headliners }) => [id, headliners.map(({ artistId }) => artistId)]),
      unannounced?.tourDates.map(({ id, headliners }) => [id, headliners]),
    ]).toEqual([
      [[date.shown, [artist.lead]]],
      [
        [date.bare, []],
        [date.toBeNamed, []],
        [date.stillToBeNamed, []],
      ],
    ]);
  });

  it('reads one tour alike, and a tour whose dates are all hidden as absent', async () => {
    const [mixed] = await find(`${word} mixed`);

    expect(await TourRepository.findPublicById(tour.mixed)).toEqual(mixed);
    expect([
      await TourRepository.findPublicById(tour.hidden),
      await TourRepository.findPublicById('nope'),
    ]).toEqual([null, null]);
  });

  it('finds a tour by a venue or headliner that shows', async () => {
    expect([idsOf(await find(VENUE_WORD)), idsOf(await find(LEAD_WORD))]).toEqual([
      [tour.mixed],
      [tour.mixed],
    ]);
  });

  it('finds nothing by a hidden artist, or by the venue of a date that is hidden', async () => {
    expect([await find(HIDDEN_WORD), await find(HIDDEN_VENUE_WORD)]).toEqual([[], []]);
  });
});
