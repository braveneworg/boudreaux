/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import { ARTIST_ID, DATE_ID, TOUR_ID, VENUE_ID } from '@/test-utils/tour-rows';

import { containsText, isPresent } from './filter-kit';
import { publicTourFilter, tourFilter } from './tour-filter';
import { publicArtist } from './visibility';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const venues = fakeModel();
const artists = fakeModel();
const headliners = fakeModel();
const dates = fakeModel();
const HIDDEN_ARTIST = '507f1f77bcf86cd799439035';
const text = containsText('ceschi');
const OWN_TEXT = [{ title: text }, { subtitle: text }, { subtitle2: text }, { description: text }];

const billed = (tourDateId: string, artistId: string): object => ({ tourDateId, artistId });

beforeEach(() => {
  useFakeModels({
    venue: venues,
    artist: artists,
    tourDateHeadliner: headliners,
    tourDate: dates,
  });
});

/** Have these headliners be stored, `ARTIST_ID` public, and these dates be read in turn. */
const billsStored = (rows: object[], hiddenDates: object[], shownDates: object[]): void => {
  headliners.find.mockReturnValueOnce(fakeQuery(rows));
  artists.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST_ID }]));
  dates.find.mockReturnValueOnce(fakeQuery(hiddenDates));
  dates.find.mockReturnValueOnce(fakeQuery(shownDates));
};

/** Have a search find one venue, one artist billed on one date, and one tour. */
const searchFinds = (): void => {
  venues.find.mockReturnValueOnce(fakeQuery([{ _id: VENUE_ID }]));
  artists.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST_ID }]));
  headliners.find.mockReturnValueOnce(fakeQuery([{ tourDateId: DATE_ID }]));
  dates.find.mockReturnValueOnce(fakeQuery([{ tourId: TOUR_ID }]));
};

const ARTIST_NAME = { $or: [{ firstName: text }, { surname: text }, { displayName: text }] };
const ON_THE_DATE = { $or: [{ venueId: { $in: [VENUE_ID] } }, { _id: { $in: [DATE_ID] } }] };
const FOUND = { $or: [...OWN_TEXT, { _id: { $in: [TOUR_ID] } }] };

describe('tourFilter', () => {
  it('reads every tour with no search', async () => {
    expect(await tourFilter()).toEqual({});
  });

  it('searches the tour, its venues and its headliners, whoever they are', async () => {
    searchFinds();

    expect(await tourFilter('ceschi')).toEqual(FOUND);
    expect([
      venues.find.mock.calls,
      artists.find.mock.calls,
      headliners.find.mock.calls,
      dates.find.mock.calls,
    ]).toEqual([
      [[{ $or: [{ name: text }, { city: text }, { state: text }] }]],
      [[ARTIST_NAME]],
      [[{ artistId: { $in: [ARTIST_ID] } }, { tourDateId: 1 }]],
      [[ON_THE_DATE, { tourId: 1 }]],
    ]);
  });
});

describe('publicTourFilter', () => {
  it('leaves out a tour whose every date bills artists, none of them public', async () => {
    billsStored(
      [billed('a', HIDDEN_ARTIST), billed('b', HIDDEN_ARTIST), billed('b', ARTIST_ID)],
      [{ tourId: TOUR_ID }],
      []
    );

    expect(await publicTourFilter()).toEqual({ _id: { $nin: [TOUR_ID] } });
    expect([headliners.find.mock.calls, artists.find.mock.calls]).toEqual([
      [[isPresent('artistId'), { tourDateId: 1, artistId: 1 }]],
      [[{ _id: { $in: [HIDDEN_ARTIST, HIDDEN_ARTIST, ARTIST_ID] }, ...publicArtist.filter }]],
    ]);
    expect(dates.find.mock.calls).toEqual([
      [{ _id: { $in: ['a'] } }, { tourId: 1 }],
      [{ tourId: { $in: [TOUR_ID] }, _id: { $nin: ['a'] } }, { tourId: 1 }],
    ]);
  });

  it('keeps a tour that still has a date that shows', async () => {
    billsStored([billed('a', HIDDEN_ARTIST)], [{ tourId: TOUR_ID }], [{ tourId: TOUR_ID }]);

    expect(await publicTourFilter()).toEqual({ _id: { $nin: [] } });
  });

  it('searches names of public headliners only, on dates the public may see', async () => {
    billsStored([billed('a', HIDDEN_ARTIST)], [{ tourId: 'hidden-tour' }], []);
    searchFinds();

    expect(await publicTourFilter('ceschi')).toEqual({
      ...FOUND,
      _id: { $nin: ['hidden-tour'] },
    });
    expect([artists.find.mock.lastCall, dates.find.mock.lastCall]).toEqual([
      [{ ...ARTIST_NAME, ...publicArtist.filter }],
      [{ ...ON_THE_DATE, _id: { $nin: ['a'] } }, { tourId: 1 }],
    ]);
  });
});
