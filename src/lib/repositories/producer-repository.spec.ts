/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  FAKE_SESSION,
  fakeModel,
  fakeQuery,
  NO_SERVER,
  useFakeModels,
} from '@/test-utils/fake-data-model';

import { containsText, equalsText } from './_internal/filter-kit';
import { ProducerRepository } from './producer-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const VIDEO_ID = 'f'.repeat(24);
const ADMIN_ID = 'e'.repeat(24);
const RICK = { _id: 'a'.repeat(24), name: 'Rick Rubin' };
const QUINCY = { _id: 'b'.repeat(24), name: 'Quincy Jones' };
const SUMMARY = { _id: 1, name: 1 };
const summaryOf = ({ _id, name }: typeof RICK): object => ({ id: _id, name });

const producers = fakeModel();
const credits = fakeModel();

/** Have each lookup by name answer the next of these. */
const lookupsAnswer = (...found: Array<typeof RICK | null>): void => {
  for (const producer of found) producers.findOne.mockReturnValueOnce(fakeQuery(producer));
};

/** Have the next create answer this stored producer. */
const createAnswers = (stored: typeof RICK): void => {
  producers.create.mockResolvedValueOnce({ toObject: () => stored });
};

describe('ProducerRepository', () => {
  beforeEach(() => {
    useFakeModels({ producer: producers, videoProducer: credits });
  });

  describe('search', () => {
    it('filters by case-insensitive name contains, ordered asc with a take limit', async () => {
      const reading = fakeQuery([RICK]);
      producers.find.mockReturnValueOnce(reading);

      expect(await ProducerRepository.search('rick', 10)).toEqual([summaryOf(RICK)]);
      expect(producers.find.mock.calls).toEqual([[{ name: containsText('rick') }, SUMMARY]]);
      expect(reading.chain).toEqual([['sort', { name: 1 }], ['limit', 10], ['lean']]);
    });

    it('answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await ProducerRepository.search('rick', 0)).toEqual([]);
      expect(producers.find).not.toHaveBeenCalled();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      producers.find.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(ProducerRepository.search('rick', 10)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('findOrCreateByName', () => {
    it('returns an existing producer without creating when name matches', async () => {
      lookupsAnswer(RICK);

      expect(await ProducerRepository.findOrCreateByName('Rick Rubin')).toEqual(summaryOf(RICK));
      expect(producers.create).not.toHaveBeenCalled();
    });

    it('creates a producer when no match exists', async () => {
      lookupsAnswer(null);
      createAnswers(QUINCY);

      const result = await ProducerRepository.findOrCreateByName('Quincy Jones', ADMIN_ID);

      expect(result).toEqual(summaryOf(QUINCY));
      expect(producers.create.mock.calls).toEqual([
        [{ name: 'Quincy Jones', createdBy: ADMIN_ID }],
      ]);
    });

    it('stores no creator when none is given', async () => {
      lookupsAnswer(null);
      createAnswers(QUINCY);

      await ProducerRepository.findOrCreateByName('Quincy Jones');

      expect(producers.create.mock.calls).toEqual([[{ name: 'Quincy Jones', createdBy: null }]]);
    });

    it('trims whitespace before searching and creating', async () => {
      const lookup = fakeQuery(null);
      producers.findOne.mockReturnValueOnce(lookup);
      createAnswers(QUINCY);

      await ProducerRepository.findOrCreateByName('  Trimmed  ');

      expect(producers.findOne.mock.calls).toEqual([[{ name: equalsText('Trimmed') }, SUMMARY]]);
      expect(lookup.chain).toEqual([['sort', { _id: 1 }], ['lean']]);
      expect(producers.create.mock.calls).toEqual([[expect.objectContaining({ name: 'Trimmed' })]]);
    });

    it('recovers from a duplicate-name race by re-finding the winner', async () => {
      lookupsAnswer(null, RICK);
      producers.create.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 11000 }));

      expect(await ProducerRepository.findOrCreateByName('Rick Rubin')).toEqual(summaryOf(RICK));
    });

    it('throws when create fails and the recovery re-find yields nothing', async () => {
      lookupsAnswer(null, null);
      const failure = new Error('boom');
      producers.create.mockRejectedValueOnce(failure);

      await expect(ProducerRepository.findOrCreateByName('Ghost')).rejects.toMatchObject({
        message: 'Failed to create producer "Ghost"',
        cause: failure,
      });
    });

    it("fails as a DataError with the create's own code when no one else stored the name", async () => {
      lookupsAnswer(null, null);
      const timedOut = Object.assign(new Error('operation exceeded time limit'), { code: 50 });
      producers.create.mockRejectedValueOnce(timedOut);

      await expect(ProducerRepository.findOrCreateByName('Ghost')).rejects.toMatchObject({
        name: 'DataError',
        code: 'TIMEOUT',
      });
    });
  });

  describe('replaceForVideo', () => {
    it('deletes prior joins then inserts dense-ordered rows inside a transaction', async () => {
      const deleting = fakeQuery({ deletedCount: 2 });
      credits.deleteMany.mockReturnValueOnce(deleting);

      await ProducerRepository.replaceForVideo(VIDEO_ID, [RICK._id, QUINCY._id]);

      expect(credits.deleteMany.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
      expect(deleting.chain).toEqual([['session', FAKE_SESSION]]);
      expect(credits.insertMany.mock.calls).toEqual([
        [
          [
            { videoId: VIDEO_ID, producerId: RICK._id, sortOrder: 0 },
            { videoId: VIDEO_ID, producerId: QUINCY._id, sortOrder: 1 },
          ],
          { session: FAKE_SESSION },
        ],
      ]);
      expect(credits.deleteMany).toHaveBeenCalledBefore(credits.insertMany);
    });

    it('inserts nothing for an empty producerIds array', async () => {
      credits.deleteMany.mockReturnValueOnce(fakeQuery({ deletedCount: 1 }));

      await ProducerRepository.replaceForVideo(VIDEO_ID, []);

      expect(credits.deleteMany.mock.calls).toEqual([[{ videoId: VIDEO_ID }]]);
      expect(credits.insertMany).not.toHaveBeenCalled();
    });
  });

  describe('findByVideoId', () => {
    const creditOf = ({ _id }: typeof RICK): object => ({ _id: 'credit', producerId: _id });

    it('returns producer summaries ordered by sortOrder', async () => {
      const reading = fakeQuery([creditOf(RICK), creditOf(QUINCY)]);
      credits.find.mockReturnValueOnce(reading);
      producers.find.mockReturnValueOnce(fakeQuery([QUINCY, RICK]));

      const result = await ProducerRepository.findByVideoId(VIDEO_ID);

      expect(result).toEqual([summaryOf(RICK), summaryOf(QUINCY)]);
      expect(credits.find.mock.calls).toEqual([[{ videoId: VIDEO_ID }, { producerId: 1 }]]);
      expect(reading.chain).toEqual([['sort', { sortOrder: 1 }], ['lean']]);
      expect(producers.find.mock.calls).toEqual([
        [{ _id: { $in: [RICK._id, QUINCY._id] } }, SUMMARY],
      ]);
    });

    it('leaves out a credit whose producer is not stored', async () => {
      credits.find.mockReturnValueOnce(fakeQuery([creditOf(RICK), creditOf(QUINCY)]));
      producers.find.mockReturnValueOnce(fakeQuery([QUINCY]));

      expect(await ProducerRepository.findByVideoId(VIDEO_ID)).toEqual([summaryOf(QUINCY)]);
    });
  });
});
