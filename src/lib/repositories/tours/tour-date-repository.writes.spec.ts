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
  ARTIST_ID,
  DATE_ID,
  TOUR_ID,
  VENUE_ID,
  rowOf,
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
const dateImages = fakeModel();
const artists = fakeModel();
const SECOND_ARTIST = '507f1f77bcf86cd799439035';
const IN_SESSION = { session: FAKE_SESSION };
/** The two headliners a write bills, in the order given. */
const BILL = [
  { tourDateId: DATE_ID, artistId: ARTIST_ID, sortOrder: 0 },
  { tourDateId: DATE_ID, artistId: SECOND_ARTIST, sortOrder: 1 },
];

describe('TourDateRepository writes', () => {
  // Every named record is stored, unless a test says otherwise.
  beforeEach(() => {
    [tours, venues].forEach(({ countDocuments }) =>
      countDocuments.mockImplementation(() => fakeQuery(1))
    );
    [headliners, artists].forEach(({ find }) => find.mockImplementation(() => fakeQuery([])));
    dates.find.mockImplementation(() => fakeQuery([storedTourDate()]));
    tours.find.mockImplementation(() => fakeQuery([storedTour()]));
    venues.find.mockImplementation(() => fakeQuery([storedVenue()]));
    dates.create.mockImplementation(async () => [
      { _id: DATE_ID, toObject: () => storedTourDate() },
    ]);
    dates.updateOne.mockImplementation(() => fakeQuery({ matchedCount: 1 }));
    headliners.deleteMany.mockImplementation(() => fakeQuery({ deletedCount: 1 }));
    useFakeModels({
      tourDate: dates,
      tour: tours,
      venue: venues,
      tourDateHeadliner: headliners,
      tourDateImage: dateImages,
      artist: artists,
    });
  });

  describe('create', () => {
    const data = {
      tourId: TOUR_ID,
      venueId: VENUE_ID,
      startDate: new Date('2026-06-01T00:00:00.000Z'),
      showStartTime: new Date('2026-06-01T20:00:00.000Z'),
    };

    it.each([
      ['a time zone', { timeZone: 'America/Chicago' }],
      ['an offset', { utcOffset: -300 }],
      ['neither', {}],
    ])('creates a date with %s, answering it alone', async (_case, optional) => {
      const created = await TourDateRepository.create({ ...data, ...optional, headlinerIds: [] });

      expect(created).toEqual(rowOf(storedTourDate()));
      expect(dates.create.mock.calls).toEqual([[[{ ...data, ...optional }], IN_SESSION]]);
    });

    it('bills the headliners in the order given, in the same transaction', async () => {
      await TourDateRepository.create({ ...data, headlinerIds: [ARTIST_ID, SECOND_ARTIST] });

      expect(headliners.insertMany.mock.calls).toEqual([[BILL, IN_SESSION]]);
    });

    it('bills nobody when no headliner is given', async () => {
      await TourDateRepository.create({ ...data, headlinerIds: [] });

      expect(headliners.insertMany).not.toHaveBeenCalled();
    });

    it.each([
      ['tour', tours],
      ['venue', venues],
    ])('is NOT_FOUND when the %s is not stored, creating nothing', async (_named, model) => {
      model.countDocuments.mockReturnValueOnce(fakeQuery(0));

      await expect(
        TourDateRepository.create({ ...data, headlinerIds: [ARTIST_ID] })
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(dates.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const SOON = new Date('2026-07-01T19:00:00.000Z');

    it.each([
      ['startDate', { startDate: SOON }],
      ['endDate', { endDate: SOON }],
      ['showStartTime', { showStartTime: SOON }],
      ['showEndTime', { showEndTime: SOON }],
      ['doorsOpenAt', { doorsOpenAt: SOON }],
      ['ticketsUrl', { ticketsUrl: 'https://tickets.example.com' }],
      ['ticketPrices', { ticketPrices: '$25 - $50' }],
      ['notes', { notes: 'Special event notes' }],
      ['venueId', { venueId: VENUE_ID }],
      ['timeZone', { timeZone: 'Europe/London' }],
      ['timeZone, cleared by null', { timeZone: null }],
      ['utcOffset', { utcOffset: -360 }],
      ['utcOffset of zero', { utcOffset: 0 }],
      ['utcOffset, cleared by null', { utcOffset: null }],
    ])('writes %s, and no other field', async (_field, data) => {
      await TourDateRepository.update(DATE_ID, data);

      expect(dates.updateOne.mock.calls).toEqual([[{ _id: DATE_ID }, { $set: data }]]);
    });

    it.each([
      ['startDate', { startDate: null }],
      ['endDate', { endDate: null }],
      ['showStartTime', { showStartTime: null }],
      ['showEndTime', { showEndTime: null }],
      ['doorsOpenAt', { doorsOpenAt: null }],
      ['ticketsUrl', { ticketsUrl: null }],
      ['ticketPrices', { ticketPrices: null }],
      ['notes', { notes: null }],
      ['notes, when empty', { notes: '' }],
      ['ticketIconUrl, whatever it is', { ticketIconUrl: 'https://icon.example.com' }],
    ])('leaves %s as it was, not cleared by null', async (_field, data) => {
      await TourDateRepository.update(DATE_ID, data);

      expect(dates.updateOne.mock.calls).toEqual([[{ _id: DATE_ID }, { $set: {} }]]);
    });

    it('answers the date whole', async () => {
      expect(await TourDateRepository.update(DATE_ID, { notes: 'n' })).toEqual({
        ...rowOf(storedTourDate()),
        venue: rowOf(storedVenue()),
        tour: rowOf(storedTour()),
        headliners: [],
      });
    });

    it('replaces the whole bill, in the same transaction', async () => {
      const clearing = fakeQuery({ deletedCount: 1 });
      headliners.deleteMany.mockReturnValueOnce(clearing);

      await TourDateRepository.update(DATE_ID, { headlinerIds: [ARTIST_ID, SECOND_ARTIST] });

      expect([headliners.deleteMany.mock.calls, clearing.chain]).toEqual([
        [[{ tourDateId: DATE_ID }]],
        [['session', FAKE_SESSION]],
      ]);
      expect(headliners.insertMany.mock.calls).toEqual([[BILL, IN_SESSION]]);
    });

    it('clears the bill when given no headliners', async () => {
      await TourDateRepository.update(DATE_ID, { headlinerIds: [] });

      expect(headliners.deleteMany.mock.calls).toEqual([[{ tourDateId: DATE_ID }]]);
      expect(headliners.insertMany).not.toHaveBeenCalled();
    });

    it('leaves the bill alone when headliners are not given', async () => {
      await TourDateRepository.update(DATE_ID, { notes: 'no headliner change' });

      expect(headliners.deleteMany).not.toHaveBeenCalled();
      expect(headliners.insertMany).not.toHaveBeenCalled();
    });

    it('is NOT_FOUND when no date has the id, leaving the bill alone', async () => {
      dates.updateOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(
        TourDateRepository.update(DATE_ID, { headlinerIds: [ARTIST_ID] })
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(headliners.deleteMany).not.toHaveBeenCalled();
    });

    it('is NOT_FOUND when the new venue is not stored, writing nothing', async () => {
      venues.countDocuments.mockReturnValueOnce(fakeQuery(0));

      await expect(TourDateRepository.update(DATE_ID, { venueId: VENUE_ID })).rejects.toMatchObject(
        { code: 'NOT_FOUND' }
      );
      expect(dates.updateOne).not.toHaveBeenCalled();
    });

    it('is NOT_FOUND when the date cannot be read back whole', async () => {
      tours.find.mockReturnValueOnce(fakeQuery([]));

      await expect(TourDateRepository.update(DATE_ID, { notes: 'n' })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('delete', () => {
    it('deletes a date, answering it', async () => {
      dates.findOne.mockReturnValueOnce(fakeQuery(storedTourDate()));
      dateImages.find.mockReturnValueOnce(fakeQuery([]));
      dateImages.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 0 }));
      dates.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      expect(await TourDateRepository.delete(DATE_ID)).toEqual(rowOf(storedTourDate()));
      expect(dates.deleteMany.mock.calls).toEqual([[{ _id: { $in: [DATE_ID] } }]]);
      expect(dateImages.deleteMany.mock.calls).toEqual([[{ tourDateId: { $in: [DATE_ID] } }]]);
    });

    it('is NOT_FOUND when no date has the id', async () => {
      dates.findOne.mockReturnValueOnce(fakeQuery(null, NO_DOCUMENT));

      await expect(TourDateRepository.delete(DATE_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });
});
