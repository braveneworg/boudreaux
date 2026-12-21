/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ARTIST_OWN_PAGE_FIELDS, ARTIST_PRIVATE_FIELDS } from '@/lib/types/domain/artist';
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import {
  ARTIST_ID,
  DATE_ID,
  TOUR_ID,
  VENUE_ID,
  rowOf,
  storedArtist,
  storedHeadliner,
  storedTour,
  storedTourDate,
  storedVenue,
} from '@/test-utils/tour-rows';

import { TourDateRepository } from './tour-date-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const dates = fakeModel();
const tours = fakeModel();
const venues = fakeModel();
const headliners = fakeModel();
const artists = fakeModel();
const SOONEST_FIRST = ['sort', { startDate: 1, _id: 1 }];

/** Have the next read answer these dates, with the tour, venue and headliner they name. */
const datesStored = (
  stored: object[],
  named: { tour?: object } = {}
): ReturnType<typeof fakeQuery> => {
  const { tour = storedTour() } = named;
  const reading = fakeQuery(stored);
  dates.find.mockReturnValueOnce(reading);
  venues.find.mockReturnValueOnce(fakeQuery([storedVenue()]));
  headliners.find.mockReturnValueOnce(fakeQuery([storedHeadliner()]));
  artists.find.mockReturnValueOnce(fakeQuery([storedArtist()]));
  tours.find.mockReturnValueOnce(fakeQuery([tour]));
  return reading;
};

const WHOLE = {
  ...rowOf(storedTourDate()),
  venue: rowOf(storedVenue()),
  tour: rowOf(storedTour()),
  headliners: [
    {
      ...rowOf(storedHeadliner()),
      artist: expect.objectContaining({ id: ARTIST_ID, slug: 'ceschi', displayName: 'Ceschi' }),
    },
  ],
};

describe('TourDateRepository reads', () => {
  beforeEach(() => {
    useFakeModels({
      tourDate: dates,
      tour: tours,
      venue: venues,
      tourDateHeadliner: headliners,
      artist: artists,
    });
  });

  describe('findByTourId', () => {
    it('reads the dates of a tour whole, soonest first', async () => {
      const reading = datesStored([storedTourDate()]);

      expect(await TourDateRepository.findByTourId(TOUR_ID)).toEqual([WHOLE]);
      expect([dates.find.mock.calls, reading.chain]).toEqual([
        [[{ tourId: TOUR_ID }]],
        [SOONEST_FIRST, ['lean']],
      ]);
      expect([tours.find.mock.calls, venues.find.mock.calls]).toEqual([
        [[{ _id: { $in: [TOUR_ID] } }]],
        [[{ _id: { $in: [VENUE_ID] } }]],
      ]);
    });

    it('answers an empty list for an id that is not one, without reading', async () => {
      expect(await TourDateRepository.findByTourId('invalid-id')).toEqual([]);
      expect(dates.find).not.toHaveBeenCalled();
    });

    it('answers an empty list for a tour with no dates', async () => {
      datesStored([]);

      expect(await TourDateRepository.findByTourId(TOUR_ID)).toEqual([]);
    });

    it('leaves out a date whose tour is not stored', async () => {
      datesStored([storedTourDate()], { tour: storedTour({ _id: DATE_ID }) });

      expect(await TourDateRepository.findByTourId(TOUR_ID)).toEqual([]);
    });

    // Tour dates are read by the public API too (`/api/tours/[tourId]/dates`),
    // so an artist carries only its public scalars (#765), and no bio.
    it.each([...ARTIST_PRIVATE_FIELDS, ...ARTIST_OWN_PAGE_FIELDS])(
      'never reads the artist field %s',
      async (field) => {
        datesStored([storedTourDate()]);

        await TourDateRepository.findByTourId(TOUR_ID);

        expect(artists.find.mock.calls[0][1]).not.toHaveProperty(field);
      }
    );
  });

  describe('findById', () => {
    it('reads one date whole', async () => {
      datesStored([storedTourDate()]);

      expect(await TourDateRepository.findById(DATE_ID)).toEqual(WHOLE);
      expect(dates.find.mock.calls).toEqual([[{ _id: DATE_ID }]]);
    });

    it('answers null for an id that is not one, without reading', async () => {
      expect(await TourDateRepository.findById('not-valid')).toBeNull();
      expect(dates.find).not.toHaveBeenCalled();
    });

    it('answers null for a date that is not stored', async () => {
      datesStored([]);

      expect(await TourDateRepository.findById(DATE_ID)).toBeNull();
    });

    it.each([...ARTIST_PRIVATE_FIELDS, ...ARTIST_OWN_PAGE_FIELDS])(
      'never reads the artist field %s',
      async (field) => {
        datesStored([storedTourDate()]);

        await TourDateRepository.findById(DATE_ID);

        expect(artists.find.mock.calls[0][1]).not.toHaveProperty(field);
      }
    );
  });

  describe('upcoming dates', () => {
    const FROM_NOW = { startDate: { $gte: expect.any(Date) } };

    it.each([
      ['every one', undefined, []],
      ['as many as asked', 5, [['limit', 5]]],
    ])('reads the dates from now on, soonest first: %s', async (_case, limit, limited) => {
      const reading = datesStored([storedTourDate()]);

      expect(await TourDateRepository.findUpcoming(limit)).toEqual([WHOLE]);
      expect([dates.find.mock.calls, reading.chain]).toEqual([
        [[FROM_NOW]],
        [SOONEST_FIRST, ...limited, ['lean']],
      ]);
    });

    it('counts them', async () => {
      dates.countDocuments.mockReturnValueOnce(fakeQuery(4));

      expect(await TourDateRepository.countUpcoming()).toBe(4);
      expect(dates.countDocuments.mock.calls).toEqual([[FROM_NOW]]);
    });
  });

  describe('countByTourId', () => {
    it('counts the dates of a tour', async () => {
      dates.countDocuments.mockReturnValueOnce(fakeQuery(3));

      expect(await TourDateRepository.countByTourId(TOUR_ID)).toBe(3);
      expect(dates.countDocuments.mock.calls).toEqual([[{ tourId: TOUR_ID }]]);
    });

    it('answers 0 for an id that is not one, without reading', async () => {
      expect(await TourDateRepository.countByTourId('bad-id')).toBe(0);
      expect(dates.countDocuments).not.toHaveBeenCalled();
    });
  });
});
