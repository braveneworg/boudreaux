/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import { DATE_ID, TOUR_ID, rowOf, storedHeadliner, storedTour } from '@/test-utils/tour-rows';

import { TourRepository } from './tour-repository';
import { containsText } from '../_internal/filter-kit';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const tours = fakeModel();
const tourImages = fakeModel();
const tourDates = fakeModel();
const headliners = fakeModel();
const dateImages = fakeModel();
const artists = fakeModel();
const venues = fakeModel();
const related = [tourImages, tourDates, headliners, dateImages, artists, venues];
const whole = { ...rowOf(storedTour()), images: [], tourDates: [] };
const NEWEST_FIRST = ['sort', { createdAt: -1, _id: -1 }];

/** Have the next tour listing answer these tours. */
const toursStored = (stored: object[]): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(stored);
  tours.find.mockReturnValueOnce(reading);
  return reading;
};

/** Have the only date of the stored tour bill one artist, who is hidden. */
const everyDateHidden = (): void => {
  headliners.find.mockReturnValueOnce(fakeQuery([storedHeadliner()]));
  artists.find.mockReturnValueOnce(fakeQuery([]));
  tourDates.find.mockReturnValueOnce(fakeQuery([{ tourId: TOUR_ID }]));
};

describe('TourRepository', () => {
  // Whatever a test does not store is not stored: every other read is empty.
  beforeEach(() => {
    related.forEach(({ find }) => find.mockImplementation(() => fakeQuery([])));
    useFakeModels({
      tour: tours,
      tourImage: tourImages,
      tourDate: tourDates,
      tourDateHeadliner: headliners,
      tourDateImage: dateImages,
      artist: artists,
      venue: venues,
    });
  });

  describe('findAll', () => {
    it('lists every tour whole, newest first', async () => {
      const reading = toursStored([storedTour()]);

      expect(await TourRepository.findAll()).toEqual([whole]);
      expect([tours.find.mock.calls, reading.chain]).toEqual([[[{}]], [NEWEST_FIRST, ['lean']]]);
    });

    it('narrows by the search', async () => {
      toursStored([]);

      await TourRepository.findAll({ search: 'Summer' });

      expect(tours.find.mock.calls[0][0].$or).toContainEqual({ title: containsText('Summer') });
    });

    it.each([
      [
        'skip and take',
        { skip: 24, take: 12 },
        [
          ['skip', 24],
          ['limit', 12],
        ],
      ],
      ['a skip alone', { skip: 24 }, [['skip', 24]]],
      ['a take alone', { take: 12 }, [['limit', 12]]],
      [
        'page and limit',
        { page: 2, limit: 25 },
        [
          ['skip', 25],
          ['limit', 25],
        ],
      ],
      [
        'skip and take over page and limit',
        { skip: 1, take: 2, page: 9, limit: 9 },
        [
          ['skip', 1],
          ['limit', 2],
        ],
      ],
      ['nothing for a page with no limit', { page: 2 }, []],
    ])('pages by %s', async (_case, params, paging) => {
      const reading = toursStored([]);

      await TourRepository.findAll(params);

      expect(reading.chain).toEqual([NEWEST_FIRST, ...paging, ['lean']]);
    });

    it('takes none when asked for none, which MongoDB would read as no limit', async () => {
      expect(await TourRepository.findAll({ take: 0 })).toEqual([]);
      expect(tours.find).not.toHaveBeenCalled();
    });
  });

  describe('public reads (ADR-0015)', () => {
    it('leaves out in the database the tours whose dates are all hidden, so no page is short', async () => {
      everyDateHidden();
      const reading = toursStored([storedTour()]);

      await TourRepository.findAllPublic({ skip: 24, take: 12 });

      expect(tours.find.mock.calls).toEqual([[{ _id: { $nin: [TOUR_ID] } }]]);
      expect(reading.chain).toEqual([NEWEST_FIRST, ['skip', 24], ['limit', 12], ['lean']]);
    });

    it('returns only the dates the public may see', async () => {
      everyDateHidden();
      toursStored([storedTour()]);

      expect(await TourRepository.findAllPublic()).toEqual([whole]);
      expect(tourDates.find).toHaveBeenLastCalledWith({
        tourId: { $in: [TOUR_ID] },
        _id: { $nin: [DATE_ID] },
      });
    });

    it('reads one tour alike', async () => {
      tours.findById.mockReturnValueOnce(fakeQuery(storedTour()));

      expect(await TourRepository.findPublicById(TOUR_ID)).toEqual(whole);
      expect(tourDates.find).toHaveBeenLastCalledWith({
        tourId: { $in: [TOUR_ID] },
        _id: { $nin: [] },
      });
    });

    it.each([TOUR_ID, TOUR_ID.toUpperCase()])(
      'answers null for a tour whose dates are all hidden, asked for as %s',
      async (id) => {
        everyDateHidden();

        expect(await TourRepository.findPublicById(id)).toBeNull();
        expect(tours.findById).not.toHaveBeenCalled();
      }
    );

    it('answers null for a tour that is not stored', async () => {
      tours.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await TourRepository.findPublicById(TOUR_ID)).toBeNull();
    });

    it('does not read for a malformed id', async () => {
      expect(await TourRepository.findPublicById('nope')).toBeNull();
      expect(headliners.find).not.toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('finds a tour whole, unfiltered', async () => {
      tours.findById.mockReturnValueOnce(fakeQuery(storedTour()));

      expect(await TourRepository.findById(TOUR_ID)).toEqual(whole);
      expect([tours.findById.mock.calls, tourDates.find.mock.calls]).toEqual([
        [[TOUR_ID]],
        [[{ tourId: { $in: [TOUR_ID] } }]],
      ]);
    });

    it('answers null when none is stored, and reads nothing for a malformed id', async () => {
      tours.findById.mockReturnValueOnce(fakeQuery(null));

      expect([
        await TourRepository.findById(TOUR_ID),
        await TourRepository.findById('missing-id'),
      ]).toEqual([null, null]);
      expect(tours.findById).toHaveBeenCalledTimes(1);
    });
  });

  describe('count', () => {
    it('counts every tour, or those a search finds', async () => {
      tours.countDocuments.mockReturnValueOnce(fakeQuery(42)).mockReturnValueOnce(fakeQuery(5));

      expect([
        await TourRepository.count(),
        await TourRepository.count({ search: 'Summer' }),
      ]).toEqual([42, 5]);
      expect(tours.countDocuments.mock.calls).toEqual([
        [{}],
        [
          {
            $or: expect.arrayContaining([
              { title: containsText('Summer') },
              { description: containsText('Summer') },
            ]),
          },
        ],
      ]);
    });
  });
});
