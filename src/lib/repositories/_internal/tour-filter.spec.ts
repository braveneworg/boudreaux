/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import { ARTIST_ID, DATE_ID, TOUR_ID, VENUE_ID } from '@/test-utils/tour-rows';

import { containsText } from './filter-kit';
import { readHiddenTours, tourListFilter } from './tour-filter';
import { publicArtist } from './visibility';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const venues = fakeModel();
const artists = fakeModel();
const headliners = fakeModel();
const dates = fakeModel();
const HIDDEN_ARTIST = '507f1f77bcf86cd799439035';
const text = containsText('ceschi');
const OWN_TEXT = [{ title: text }, { subtitle: text }, { subtitle2: text }, { description: text }];
const HIDDEN = { dateIds: ['hidden-date'], tourIds: ['hidden-tour'] };

const billed = (tourDateId: string, artistId: string): object => ({ tourDateId, artistId });

beforeEach(() => {
  useFakeModels({
    venue: venues,
    artist: artists,
    tourDateHeadliner: headliners,
    tourDate: dates,
  });
});

describe('readHiddenTours', () => {
  /** Have these headliners be stored, `ARTIST_ID` public, and these dates be read in turn. */
  const stored = (rows: object[], hiddenDates: object[], shownDates: object[]): void => {
    headliners.find.mockReturnValueOnce(fakeQuery(rows));
    artists.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST_ID }]));
    dates.find.mockReturnValueOnce(fakeQuery(hiddenDates));
    dates.find.mockReturnValueOnce(fakeQuery(shownDates));
  };

  it('hides a date none of whose artists is public, and its tour when no other date shows', async () => {
    stored(
      [billed('a', HIDDEN_ARTIST), billed('b', HIDDEN_ARTIST), billed('b', ARTIST_ID)],
      [{ tourId: TOUR_ID }],
      []
    );

    expect(await readHiddenTours()).toEqual({ dateIds: ['a'], tourIds: [TOUR_ID] });
    expect(artists.find.mock.calls).toEqual([
      [
        {
          _id: { $in: [HIDDEN_ARTIST, HIDDEN_ARTIST, ARTIST_ID] },
          ...publicArtist.filter,
        },
      ],
    ]);
  });

  it('keeps a tour that still has a date that shows', async () => {
    stored([billed('a', HIDDEN_ARTIST)], [{ tourId: TOUR_ID }], [{ tourId: TOUR_ID }]);

    expect(await readHiddenTours()).toEqual({ dateIds: ['a'], tourIds: [] });
    expect(dates.find.mock.calls).toEqual([
      [{ _id: { $in: ['a'] } }, { tourId: 1 }],
      [{ tourId: { $in: [TOUR_ID] }, _id: { $nin: ['a'] } }, { tourId: 1 }],
    ]);
  });

  it('reads only the headliners that name an artist', async () => {
    stored([], [], []);

    expect(await readHiddenTours()).toEqual({ dateIds: [], tourIds: [] });
    expect(headliners.find.mock.calls).toEqual([
      [{ artistId: { $ne: null } }, { tourDateId: 1, artistId: 1 }],
    ]);
  });
});

describe('tourListFilter', () => {
  /** Have the search find one venue, one artist billed on one date, and one tour. */
  const found = (): void => {
    venues.find.mockReturnValueOnce(fakeQuery([{ _id: VENUE_ID }]));
    artists.find.mockReturnValueOnce(fakeQuery([{ _id: ARTIST_ID }]));
    headliners.find.mockReturnValueOnce(fakeQuery([{ tourDateId: DATE_ID }]));
    dates.find.mockReturnValueOnce(fakeQuery([{ tourId: TOUR_ID }]));
  };
  const ARTIST_NAME = { $or: [{ firstName: text }, { surname: text }, { displayName: text }] };
  const ON_THE_DATE = { $or: [{ venueId: { $in: [VENUE_ID] } }, { _id: { $in: [DATE_ID] } }] };

  it('reads every tour with no search, and for the public all but the hidden', async () => {
    expect([await tourListFilter(), await tourListFilter(undefined, HIDDEN)]).toEqual([
      {},
      { _id: { $nin: ['hidden-tour'] } },
    ]);
  });

  it('searches the tour, its venues and its headliners', async () => {
    found();

    expect(await tourListFilter('ceschi')).toEqual({
      $or: [...OWN_TEXT, { _id: { $in: [TOUR_ID] } }],
    });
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

  it('searches names of public headliners only, on dates the public may see', async () => {
    found();

    expect(await tourListFilter('ceschi', HIDDEN)).toEqual({
      _id: { $nin: ['hidden-tour'] },
      $or: [...OWN_TEXT, { _id: { $in: [TOUR_ID] } }],
    });
    expect([artists.find.mock.calls, dates.find.mock.calls]).toEqual([
      [[{ ...ARTIST_NAME, ...publicArtist.filter }]],
      [[{ ...ON_THE_DATE, _id: { $nin: ['hidden-date'] } }, { tourId: 1 }]],
    ]);
  });
});
