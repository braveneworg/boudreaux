/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { SiteSettingsRepository } from './site-settings-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const STORED = {
  _id: 'a'.repeat(24),
  key: 'carousel-rotation-interval',
  value: '8',
  updatedAt: new Date('2026-04-01T00:00:00.000Z'),
};
const { _id, ...FIELDS } = STORED;
const SETTING = { id: _id, ...FIELDS };

const settings = fakeModel();

describe('SiteSettingsRepository', () => {
  beforeEach(() => {
    useFakeModels({ siteSettings: settings });
  });

  describe('findByKey', () => {
    it('reads a setting by its unique key', async () => {
      const reading = fakeQuery(STORED);
      settings.findOne.mockReturnValueOnce(reading);

      expect(await SiteSettingsRepository.findByKey('carousel-rotation-interval')).toEqual(SETTING);
      expect(settings.findOne.mock.calls).toEqual([[{ key: 'carousel-rotation-interval' }]]);
      expect(reading.chain).toEqual([['lean']]);
    });

    it('returns null when no setting exists', async () => {
      settings.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await SiteSettingsRepository.findByKey('missing-key')).toBeNull();
    });

    it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
      settings.findOne.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

      await expect(SiteSettingsRepository.findByKey('missing-key')).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
      });
    });
  });

  describe('upsertByKey', () => {
    it('upserts the value keyed by the unique key', async () => {
      const writing = fakeQuery({ ...STORED, value: '10' });
      settings.findOneAndUpdate.mockReturnValueOnce(writing);

      const result = await SiteSettingsRepository.upsertByKey('carousel-rotation-interval', '10');

      expect(result).toEqual({ ...SETTING, value: '10' });
      expect(settings.findOneAndUpdate.mock.calls).toEqual([
        [
          { key: 'carousel-rotation-interval' },
          { $set: { value: '10' } },
          { upsert: true, returnDocument: 'after' },
        ],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
    });
  });

  describe('claimValue', () => {
    const KEY = 'submission-overdue-reminder-day';
    const TODAY = '2026-11-11';

    /** Have the conditional write move this many settings. */
    const writeMoves = (matchedCount: number): void => {
      settings.updateOne.mockReturnValueOnce(fakeQuery({ matchedCount }));
    };

    it('claims a key that holds another value, by writing the new one', async () => {
      writeMoves(1);

      await expect(SiteSettingsRepository.claimValue(KEY, TODAY)).resolves.toBe(true);
      expect(settings.updateOne.mock.calls).toEqual([
        [{ key: KEY, value: { $ne: TODAY } }, { $set: { value: TODAY } }],
      ]);
      expect(settings.create).not.toHaveBeenCalled();
    });

    it('claims a key nobody has written yet, by creating it', async () => {
      writeMoves(0);
      settings.create.mockResolvedValueOnce({});

      await expect(SiteSettingsRepository.claimValue(KEY, TODAY)).resolves.toBe(true);
      expect(settings.create.mock.calls).toEqual([[{ key: KEY, value: TODAY }]]);
    });

    it('does not claim a key that already holds the value', async () => {
      writeMoves(0);
      settings.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));

      await expect(SiteSettingsRepository.claimValue(KEY, TODAY)).resolves.toBe(false);
    });

    it('rejects with any other failure of the create', async () => {
      const outage = Object.assign(new Error('down'), { name: 'MongoNetworkError' });
      writeMoves(0);
      settings.create.mockRejectedValueOnce(outage);

      await expect(SiteSettingsRepository.claimValue(KEY, TODAY)).rejects.toMatchObject({
        name: 'DataError',
        code: 'UNAVAILABLE',
        cause: outage,
      });
    });
  });
});
