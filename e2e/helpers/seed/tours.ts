/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { database } from '../e2e-database';

/**
 * Store the tours the public tour search finds, each with one date and one
 * headliner. Two of them have the Beatles, so a search for that name answers
 * more than one; the others are found by "Rock", "Test" and "E2E Artist".
 */
export const seedTours = async (e2eArtistId: string): Promise<void> => {
  const beatles = await database.create('artist', {
    firstName: 'The',
    surname: 'Beatles',
    slug: 'the-beatles',
    displayName: 'The Beatles',
    publishedOn: new Date(),
  });
  const [fillmore, garden, roxy] = await database.createMany('venue', [
    { name: 'The Fillmore', city: 'San Francisco', state: 'CA', country: 'US' },
    { name: 'Madison Square Garden', city: 'New York', state: 'NY', country: 'US' },
    { name: 'The Roxy', city: 'Los Angeles', state: 'CA', country: 'US' },
  ]);

  const seedTour = async (
    title: string,
    { venueId, artistId, startsAt }: { venueId: string; artistId: string; startsAt: string }
  ): Promise<void> => {
    const tour = await database.create('tour', { title });
    const tourDate = await database.create('tourDate', {
      tourId: tour.id,
      venueId,
      startDate: new Date(startsAt.slice(0, 10)),
      showStartTime: new Date(startsAt),
    });
    await database.create('tourDateHeadliner', {
      tourDateId: tourDate.id,
      artistId,
      sortOrder: 0,
    });
  };
  await seedTour('E2E Summer Tour 2026', {
    venueId: fillmore.id,
    artistId: beatles.id,
    startsAt: '2026-07-15T20:00:00Z',
  });
  await seedTour('E2E Rock Festival 2026', {
    venueId: garden.id,
    artistId: e2eArtistId,
    startsAt: '2026-08-20T19:00:00Z',
  });
  await seedTour('E2E Beatles Reunion Tour', {
    venueId: roxy.id,
    artistId: beatles.id,
    startsAt: '2026-09-10T21:00:00Z',
  });
  await seedTour('E2E Test Night Out', {
    venueId: fillmore.id,
    artistId: e2eArtistId,
    startsAt: '2026-10-05T20:30:00Z',
  });
};
