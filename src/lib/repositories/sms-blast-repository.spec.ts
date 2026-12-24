/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { SmsBlastRepository } from './sms-blast-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const DATA = {
  message: 'Test announcement to all subscribers',
  sentById: 'a'.repeat(24),
  sentByEmail: 'admin@example.com',
  recipientCount: 10,
  sentCount: 9,
  failedCount: 1,
};
const STORED = {
  _id: 'b'.repeat(24),
  ...DATA,
  createdAt: new Date('2026-07-01T00:00:00.000Z'),
};
const { _id, ...FIELDS } = STORED;
const BLAST = { id: _id, ...FIELDS };

const blasts = fakeModel();

describe('SmsBlastRepository', () => {
  beforeEach(() => {
    useFakeModels({ smsBlast: blasts });
  });

  describe('create', () => {
    it('passes create data through and returns the created row', async () => {
      blasts.create.mockResolvedValueOnce({ toObject: () => STORED });

      expect(await SmsBlastRepository.create(DATA)).toEqual(BLAST);
      expect(blasts.create.mock.calls).toEqual([[DATA]]);
    });
  });

  describe('findRecent', () => {
    it.each([5, 20])('returns blasts newest first, at most the %i asked for', async (take) => {
      const reading = fakeQuery([STORED]);
      blasts.find.mockReturnValueOnce(reading);

      expect(await SmsBlastRepository.findRecent(take)).toEqual([BLAST]);
      expect(blasts.find.mock.calls).toEqual([[]]);
      expect(reading.chain).toEqual([['sort', { createdAt: -1 }], ['limit', take], ['lean']]);
    });

    it('answers none to a take of 0, which MongoDB would read as no limit', async () => {
      expect(await SmsBlastRepository.findRecent(0)).toEqual([]);
      expect(blasts.find).not.toHaveBeenCalled();
    });
  });

  describe('countSince', () => {
    const SINCE = new Date('2026-12-01T00:00:00.000Z');

    it('counts the blasts sent after a moment', async () => {
      blasts.countDocuments.mockReturnValueOnce(fakeQuery(2));

      await expect(SmsBlastRepository.countSince(SINCE)).resolves.toBe(2);
      expect(blasts.countDocuments.mock.calls).toEqual([[{ createdAt: { $gt: SINCE } }]]);
    });

    it('counts every blast when there is no moment to count from', async () => {
      blasts.countDocuments.mockReturnValueOnce(fakeQuery(7));

      await expect(SmsBlastRepository.countSince(null)).resolves.toBe(7);
      expect(blasts.countDocuments.mock.calls).toEqual([[{}]]);
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      blasts.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(SmsBlastRepository.countSince(SINCE)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });
});
