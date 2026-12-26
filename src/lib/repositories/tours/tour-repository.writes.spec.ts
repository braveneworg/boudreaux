/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  NO_DOCUMENT,
  fakeModel,
  fakeQuery,
  useFakeModels,
} from '@/test-utils/fake-data-model';
import {
  ADMIN_ID,
  DATE_ID,
  HEADLINER_ID,
  IMAGE_ID,
  TOUR_ID,
  rowOf,
  storedTour,
} from '@/test-utils/tour-rows';

import { TourRepository } from './tour-repository';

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

/** Have the next tour listing answer these tours. */
const toursStored = (stored: object[]): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(stored);
  tours.find.mockReturnValueOnce(reading);
  return reading;
};

describe('TourRepository writes', () => {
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

  it('creates a tour with its own fields alone', async () => {
    const data = {
      title: 'New Tour',
      subtitle: 'Subtitle',
      subtitle2: null,
      createdBy: ADMIN_ID,
    };
    const stored = storedTour(data);
    tours.create.mockResolvedValueOnce({ toObject: () => stored });

    expect(await TourRepository.create(data)).toEqual(rowOf(stored));
    expect(tours.create.mock.calls).toEqual([[data]]);
  });

  it('updates the fields given and the admin, answering the tour whole', async () => {
    const data = { title: 'Updated Title', subtitle: null };
    const updating = fakeQuery(storedTour({ ...data, updatedBy: ADMIN_ID }));
    tours.findOneAndUpdate.mockReturnValueOnce(updating);

    const updated = await TourRepository.update(TOUR_ID, { ...data, notes: undefined }, ADMIN_ID);

    expect(updated).toEqual({ ...whole, ...data, updatedBy: ADMIN_ID });
    expect([tours.findOneAndUpdate.mock.calls, updating.chain]).toEqual([
      [[{ _id: TOUR_ID }, { $set: { ...data, updatedBy: ADMIN_ID } }, { returnDocument: 'after' }]],
      [['orFail'], ['lean']],
    ]);
  });

  it('updates nothing, as NOT_FOUND, when no tour has the id', async () => {
    tours.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(TourRepository.update(TOUR_ID, {}, ADMIN_ID)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('deletes nothing, as NOT_FOUND, when no tour has the id', async () => {
    tours.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

    await expect(TourRepository.delete(TOUR_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(tours.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes a tour with its dates, headliners and images, in one transaction', async () => {
    tours.findOne.mockReturnValueOnce(fakeQuery(storedTour()));
    toursStored([{ _id: TOUR_ID }]);
    tourDates.find.mockReturnValueOnce(fakeQuery([{ _id: DATE_ID }]));
    headliners.find.mockReturnValueOnce(fakeQuery([{ _id: HEADLINER_ID }]));
    tourImages.find.mockReturnValueOnce(fakeQuery([{ _id: IMAGE_ID }]));
    const deleted = [tours, tourDates, headliners, dateImages, tourImages];
    const deleting = deleted.map(({ deleteMany }) => {
      const query = fakeQuery({ deletedCount: 1 });
      deleteMany.mockReturnValueOnce(query);
      return query;
    });

    expect(await TourRepository.delete(TOUR_ID)).toEqual(rowOf(storedTour()));
    expect(deleting.map(({ chain }) => chain)).toEqual(
      deleting.map(() => [['session', FAKE_SESSION]])
    );
    expect([tourDates, headliners, tourImages].map(({ find }) => find.mock.calls[0][0])).toEqual([
      { tourId: { $in: [TOUR_ID] } },
      { tourDateId: { $in: [DATE_ID] } },
      { tourId: { $in: [TOUR_ID] } },
    ]);
    // The tour by its id, and each row below it by the link that names its parent.
    expect(deleted.map(({ deleteMany }) => deleteMany.mock.calls)).toEqual([
      [[{ _id: { $in: [TOUR_ID] } }]],
      [[{ tourId: { $in: [TOUR_ID] } }]],
      [[{ tourDateId: { $in: [DATE_ID] } }]],
      [[{ tourDateId: { $in: [DATE_ID] } }]],
      [[{ tourId: { $in: [TOUR_ID] } }]],
    ]);
  });
});
