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
  storedTourImage,
  storedVenue,
} from '@/test-utils/tour-rows';

import { withPublicTourRelations, withTourRelations } from './tour-graph';

vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const images = fakeModel();
const dates = fakeModel();
const venues = fakeModel();
const headliners = fakeModel();
const artists = fakeModel();
const HIDDEN_ARTIST = '507f1f77bcf86cd799439035';

/** Have one tour's relations be stored: a date billing a public artist, a hidden one and nobody. */
const relationsStored = (): Array<ReturnType<typeof fakeQuery>> => {
  const reading = [
    fakeQuery([storedTourImage({ tourId: TOUR_ID })]),
    fakeQuery([storedTourDate()]),
    fakeQuery([
      storedHeadliner({ _id: 'h1' }),
      storedHeadliner({ _id: 'h2', artistId: HIDDEN_ARTIST, sortOrder: 1 }),
      storedHeadliner({ _id: 'h3', artistId: null, sortOrder: 2 }),
    ]),
  ];
  images.find.mockReturnValueOnce(reading[0]);
  dates.find.mockReturnValueOnce(reading[1]);
  headliners.find.mockReturnValueOnce(reading[2]);
  venues.find.mockReturnValueOnce(fakeQuery([storedVenue()]));
  artists.find.mockReturnValueOnce(
    fakeQuery([storedArtist(), storedArtist({ _id: HIDDEN_ARTIST, publishedOn: null })])
  );
  return reading;
};

const billOf = (tours: Awaited<ReturnType<typeof withTourRelations>>): unknown[] =>
  tours.flatMap(({ tourDates }) =>
    tourDates.flatMap((date) => date.headliners.map(({ id, artist }) => [id, artist?.id ?? null]))
  );

beforeEach(() => {
  useFakeModels({
    tourImage: images,
    tourDate: dates,
    venue: venues,
    tourDateHeadliner: headliners,
    artist: artists,
  });
});

describe('withTourRelations', () => {
  it('reads the images, dates and headliners, each in its order', async () => {
    const reading = relationsStored();

    const [tour] = await withTourRelations([storedTour()]);

    expect(tour).toMatchObject({
      ...rowOf(storedTour()),
      images: [rowOf(storedTourImage({ tourId: TOUR_ID }))],
      tourDates: [{ ...rowOf(storedTourDate()), venue: rowOf(storedVenue()) }],
    });
    expect(reading.map(({ chain }) => chain[0])).toEqual([
      ['sort', { displayOrder: 1, _id: 1 }],
      ['sort', { startDate: 1, _id: 1 }],
      ['sort', { sortOrder: 1, _id: 1 }],
    ]);
    expect([
      images.find.mock.calls,
      dates.find.mock.calls,
      venues.find.mock.calls,
      headliners.find.mock.calls,
    ]).toEqual([
      [[{ tourId: { $in: [TOUR_ID] } }]],
      [[{ tourId: { $in: [TOUR_ID] } }]],
      [[{ _id: { $in: [VENUE_ID] } }]],
      [[{ tourDateId: { $in: [DATE_ID] } }]],
    ]);
  });

  it('keeps every headliner for the admin, whatever the artist', async () => {
    relationsStored();

    expect(billOf(await withTourRelations([storedTour()]))).toEqual([
      ['h1', ARTIST_ID],
      ['h2', HIDDEN_ARTIST],
      ['h3', null],
    ]);
  });

  it('leaves out a date whose venue is not stored', async () => {
    images.find.mockReturnValueOnce(fakeQuery([]));
    dates.find.mockReturnValueOnce(fakeQuery([storedTourDate()]));
    headliners.find.mockReturnValueOnce(fakeQuery([]));
    venues.find.mockReturnValueOnce(fakeQuery([]));
    artists.find.mockReturnValueOnce(fakeQuery([]));

    const [tour] = await withTourRelations([storedTour()]);

    expect([tour.images, tour.tourDates]).toEqual([[], []]);
  });

  // The tour payload is public (`/api/tours`, the tours pages' dehydrated
  // state), so a headliner's artist carries only
  // its public scalars (#765), and no bio: a draft's would ride along.
  it.each([...ARTIST_PRIVATE_FIELDS, ...ARTIST_OWN_PAGE_FIELDS])(
    'never reads the artist field %s',
    async (field) => {
      relationsStored();

      await withTourRelations([storedTour()]);

      const [[, projection]] = artists.find.mock.calls;
      expect(projection).toMatchObject({ _id: 1, slug: 1, displayName: 1 });
      expect(projection).not.toHaveProperty(field);
    }
  );
});

describe('withPublicTourRelations (ADR-0015)', () => {
  /** Have the tour hold two dates: `b` billing the public artist, and `a` billing these. */
  const datesStored = (billedOnA: Array<string | null>, named: string[] = ['a', 'b']): void => {
    images.find.mockReturnValueOnce(fakeQuery([]));
    dates.find.mockReturnValueOnce(fakeQuery(named.map((_id) => storedTourDate({ _id }))));
    venues.find.mockReturnValueOnce(fakeQuery([storedVenue()]));
    headliners.find.mockReturnValueOnce(
      fakeQuery([
        ...billedOnA.map((artistId) => storedHeadliner({ tourDateId: 'a', artistId })),
        storedHeadliner({ tourDateId: 'b' }),
      ])
    );
    artists.find.mockReturnValueOnce(
      fakeQuery([storedArtist(), storedArtist({ _id: HIDDEN_ARTIST, publishedOn: null })])
    );
  };
  const publicDates = async (): Promise<unknown[]> =>
    (await withPublicTourRelations([storedTour()])).map(({ tourDates }) =>
      tourDates.map(({ id, headliners: bill }) => [id, bill.map(({ artistId }) => artistId)])
    );

  it.each([
    [
      'names only the public artists of a date',
      [HIDDEN_ARTIST, ARTIST_ID, null],
      ['a', [ARTIST_ID]],
    ],
    ['keeps a date billing nobody', [], ['a', []]],
    ['keeps a date still to be announced', [null], ['a', []]],
  ])('%s', async (_case, billedOnA, shown) => {
    datesStored(billedOnA);

    expect(await publicDates()).toEqual([[shown, ['b', [ARTIST_ID]]]]);
  });

  it.each([
    ['hidden', [HIDDEN_ARTIST, null]],
    ['not stored', ['507f1f77bcf86cd799439099']],
  ])(
    'drops a date whose only artist is %s, whatever the query let through',
    async (_case, bill) => {
      datesStored(bill);

      expect(await publicDates()).toEqual([[['b', [ARTIST_ID]]]]);
    }
  );

  it('drops a tour whose dates are all hidden', async () => {
    datesStored([HIDDEN_ARTIST], ['a']);

    expect(await publicDates()).toEqual([]);
  });

  it('keeps a tour with no dates yet', async () => {
    datesStored([], []);

    expect(await publicDates()).toEqual([[]]);
  });
});
