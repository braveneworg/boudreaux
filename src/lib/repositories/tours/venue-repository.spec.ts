/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Error as MongooseError } from 'mongoose';

import { FAKE_SESSION, fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import { ADMIN_ID, VENUE_ID, rowOf, storedVenue } from '@/test-utils/tour-rows';

import { VenueRepository } from './venue-repository';
import { containsText, equalsText } from '../_internal/filter-kit';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const venues = fakeModel();
const tourDates = fakeModel();
const venue = storedVenue();
const matching = (text: string): object => ({
  $or: [
    { name: containsText(text) },
    { address: containsText(text) },
    { city: containsText(text) },
  ],
});
const notFound = (): Error => new MongooseError.DocumentNotFoundError('no venue');

/** Have the next listing answer these venues. */
const venuesStored = (stored: object[]): ReturnType<typeof fakeQuery> => {
  const reading = fakeQuery(stored);
  venues.find.mockReturnValueOnce(reading);
  return reading;
};

describe('VenueRepository', () => {
  beforeEach(() => {
    useFakeModels({ venue: venues, tourDate: tourDates });
  });

  describe('findAll', () => {
    it('lists every venue by name', async () => {
      const reading = venuesStored([venue]);

      expect(await VenueRepository.findAll()).toEqual([rowOf(venue)]);
      expect([venues.find.mock.calls, reading.chain]).toEqual([
        [[{}]],
        [['sort', { name: 1, _id: 1 }], ['lean']],
      ]);
    });

    it.each([
      ['text in the name, address or city', { search: 'Grand' }, matching('Grand')],
      ['a whole city', { city: 'Los Angeles' }, { city: equalsText('Los Angeles') }],
      [
        'both at once',
        { search: 'Grand', city: 'Reno' },
        { ...matching('Grand'), city: equalsText('Reno') },
      ],
    ])('narrows by %s', async (_case, params, filter) => {
      venuesStored([venue]);

      await VenueRepository.findAll(params);

      expect(venues.find.mock.calls).toEqual([[filter]]);
    });

    it('reads one page when given a page and a limit', async () => {
      const reading = venuesStored([venue]);

      await VenueRepository.findAll({ page: 2, limit: 50 });

      expect(reading.chain).toEqual(
        expect.arrayContaining([
          ['skip', 50],
          ['limit', 50],
        ])
      );
    });

    it('answers an empty list when none is found', async () => {
      venuesStored([]);

      expect(await VenueRepository.findAll()).toEqual([]);
    });
  });

  describe('findRecent', () => {
    it.each([
      ['five by default', undefined, 5],
      ['as many as asked', 10, 10],
    ])('reads the newest venues, %s', async (_case, asked, limit) => {
      const reading = venuesStored([venue]);

      expect(await VenueRepository.findRecent(asked)).toEqual([rowOf(venue)]);
      expect(reading.chain).toEqual([['sort', { createdAt: -1 }], ['limit', limit], ['lean']]);
    });
  });

  describe('findById', () => {
    it('finds a venue by its id', async () => {
      venues.findById.mockReturnValueOnce(fakeQuery(venue));

      expect(await VenueRepository.findById(VENUE_ID)).toEqual(rowOf(venue));
      expect(venues.findById.mock.calls).toEqual([[VENUE_ID]]);
    });

    it('answers null for a venue that is not stored', async () => {
      venues.findById.mockReturnValueOnce(fakeQuery(null));

      expect(await VenueRepository.findById(VENUE_ID)).toBeNull();
    });
  });

  describe('findByName', () => {
    it('finds at most one venue of the whole name', async () => {
      const reading = venuesStored([venue]);

      expect(await VenueRepository.findByName('The Grand Theater')).toEqual([rowOf(venue)]);
      expect([venues.find.mock.calls, reading.chain]).toEqual([
        [[{ name: equalsText('The Grand Theater') }]],
        [['limit', 1], ['lean']],
      ]);
    });

    it('answers an empty list when no venue has the name', async () => {
      venuesStored([]);

      expect(await VenueRepository.findByName('Nonexistent Venue')).toEqual([]);
    });
  });

  describe('create', () => {
    it.each([
      ['every field', { address: '456 Another St', state: 'CA', capacity: 3000, notes: 'New' }],
      ['the required fields alone', {}],
    ])('creates a venue with %s', async (_case, optional) => {
      const data = { name: 'New Venue', city: 'Portland', createdBy: ADMIN_ID, ...optional };
      const stored = storedVenue(data);
      venues.create.mockResolvedValueOnce({ toObject: () => stored });

      expect(await VenueRepository.create(data)).toEqual(rowOf(stored));
      expect(venues.create.mock.calls).toEqual([[data]]);
    });

    it('refuses a second venue of the name and city as a DUPLICATE', async () => {
      venues.create.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }));

      await expect(
        VenueRepository.create({ name: 'The Grand Theater', city: 'Los Angeles' })
      ).rejects.toMatchObject({ code: 'DUPLICATE' });
    });
  });

  describe('update', () => {
    it.each([
      ['several fields', { name: 'Renamed', capacity: 6000 }],
      ['one field', { notes: 'Updated notes only' }],
    ])('writes %s and the admin, and nothing left undefined', async (_case, data) => {
      const stored = storedVenue({ ...data, updatedBy: ADMIN_ID });
      const updating = fakeQuery(stored);
      venues.findOneAndUpdate.mockReturnValueOnce(updating);

      const updated = await VenueRepository.update(
        VENUE_ID,
        { address: undefined, ...data },
        ADMIN_ID
      );

      expect(updated).toEqual(rowOf(stored));
      expect([venues.findOneAndUpdate.mock.calls, updating.chain]).toEqual([
        [
          [
            { _id: VENUE_ID },
            { $set: { ...data, updatedBy: ADMIN_ID } },
            { returnDocument: 'after' },
          ],
        ],
        [['orFail'], ['lean']],
      ]);
    });

    it('is NOT_FOUND when no venue has the id', async () => {
      venues.findOneAndUpdate.mockReturnValueOnce(fakeQuery(null, notFound()));

      await expect(
        VenueRepository.update(VENUE_ID, { name: 'Test' }, ADMIN_ID)
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('delete', () => {
    /** Have the venue be stored, and `using` answer whether a tour date names it. */
    const venueStored = (using: object | null): void => {
      venues.findOne.mockReturnValueOnce(fakeQuery(venue));
      venues.find.mockReturnValueOnce(fakeQuery([{ _id: VENUE_ID }]));
      tourDates.exists.mockReturnValueOnce(fakeQuery(using));
    };

    it('deletes the venue in a transaction, answering it', async () => {
      const deleting = fakeQuery({ deletedCount: 1 });
      venueStored(null);
      venues.deleteMany.mockReturnValueOnce(deleting);

      expect(await VenueRepository.delete(VENUE_ID)).toEqual(rowOf(venue));
      expect([venues.deleteMany.mock.calls, deleting.chain]).toEqual([
        [[{ _id: { $in: [VENUE_ID] } }]],
        [['session', FAKE_SESSION]],
      ]);
    });

    it('is NOT_FOUND when no venue has the id', async () => {
      venues.findOne.mockReturnValueOnce(fakeQuery(null, notFound()));

      await expect(VenueRepository.delete(VENUE_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('refuses with a VALIDATION error while a tour date names the venue', async () => {
      venueStored({ _id: 'date' });

      await expect(VenueRepository.delete(VENUE_ID)).rejects.toMatchObject({ code: 'VALIDATION' });
      expect(venues.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('count', () => {
    it.each([
      ['every venue', undefined, {}],
      ['the venues a search matches', { search: 'Theater' }, matching('Theater')],
      ['the venues of a city', { city: 'Los Angeles' }, { city: equalsText('Los Angeles') }],
    ])('counts %s', async (_case, params, filter) => {
      venues.countDocuments.mockReturnValueOnce(fakeQuery(25));

      expect(await VenueRepository.count(params)).toBe(25);
      expect(venues.countDocuments.mock.calls).toEqual([[filter]]);
    });
  });
});
