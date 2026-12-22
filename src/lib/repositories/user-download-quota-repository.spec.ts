/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';
import type { DownloadSubject } from '@/types/download-subject';

import { UserDownloadQuotaRepository } from './user-download-quota-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const quotas = fakeModel();
const USER_ID = '64b000000000000000000001';
const QUOTA_ID = '64b000000000000000000002';
const STAMP = new Date('2026-01-01T00:00:00.000Z');
const userSubject: DownloadSubject = { kind: 'user', userId: USER_ID };
const guestSubject: DownloadSubject = { kind: 'guest', visitorId: 'visitor-abc' };
const UPSERT = { upsert: true, returnDocument: 'after' };

/** A quota document as `lean()` reads it. */
const storedQuota = (fields: Record<string, unknown>): Record<string, unknown> => ({
  _id: new Types.ObjectId(QUOTA_ID),
  createdAt: STAMP,
  updatedAt: STAMP,
  ...fields,
});

describe('UserDownloadQuotaRepository', () => {
  const repo = new UserDownloadQuotaRepository();

  beforeEach(() => useFakeModels({ userDownloadQuota: quotas }));

  describe('findReleaseIds', () => {
    it('returns the stored release ids, reading only them and writing nothing', async () => {
      const reading = fakeQuery({ _id: QUOTA_ID, uniqueReleaseIds: ['r1', 'r2'] });
      quotas.findOne.mockReturnValueOnce(reading);

      const result = await repo.findReleaseIds(userSubject);

      expect(result).toEqual(['r1', 'r2']);
      expect(quotas.findOne.mock.calls).toEqual([[{ userId: USER_ID }, { uniqueReleaseIds: 1 }]]);
      expect(reading.chain).toEqual([['lean']]);
      expect(quotas.findOneAndUpdate.mock.calls).toEqual([]);
    });

    it('returns an empty list when the subject has no quota row yet', async () => {
      quotas.findOne.mockReturnValueOnce(fakeQuery(null));

      expect(await repo.findReleaseIds(guestSubject)).toEqual([]);
      expect(quotas.findOne.mock.calls[0]?.[0]).toEqual({ visitorId: 'visitor-abc' });
    });

    it('fails as a DataError when the read fails', async () => {
      quotas.findOne.mockReturnValueOnce(fakeQuery(null, new Error('connection lost')));

      await expect(repo.findReleaseIds(userSubject)).rejects.toMatchObject({ name: 'DataError' });
    });
  });

  describe('addUniqueRelease', () => {
    it('pushes the release onto a user’s row in one upsert, and returns the row', async () => {
      const writing = fakeQuery(
        storedQuota({ userId: new Types.ObjectId(USER_ID), uniqueReleaseIds: ['r1', 'r2'] })
      );
      quotas.findOneAndUpdate.mockReturnValueOnce(writing);

      const result = await repo.addUniqueRelease(userSubject, 'r2');

      expect(quotas.findOneAndUpdate.mock.calls).toEqual([
        [{ userId: USER_ID }, { $push: { uniqueReleaseIds: 'r2' } }, UPSERT],
      ]);
      expect(writing.chain).toEqual([['orFail'], ['lean']]);
      expect(result).toEqual({
        id: QUOTA_ID,
        userId: USER_ID,
        visitorId: null,
        uniqueReleaseIds: ['r1', 'r2'],
        createdAt: STAMP,
        updatedAt: STAMP,
      });
    });

    it('does not pre-fetch the row before upserting', async () => {
      quotas.findOneAndUpdate.mockReturnValueOnce(fakeQuery(storedQuota({ userId: USER_ID })));

      await repo.addUniqueRelease(userSubject, 'r1');

      expect(quotas.findOne.mock.calls).toEqual([]);
    });

    it('keys a guest’s row by the visitor alone', async () => {
      quotas.findOneAndUpdate.mockReturnValueOnce(
        fakeQuery(storedQuota({ visitorId: 'visitor-abc', uniqueReleaseIds: ['r1'] }))
      );

      const result = await repo.addUniqueRelease(guestSubject, 'r1');

      expect(quotas.findOneAndUpdate.mock.calls).toEqual([
        [{ visitorId: 'visitor-abc' }, { $push: { uniqueReleaseIds: 'r1' } }, UPSERT],
      ]);
      expect([result.userId, result.visitorId]).toEqual([null, 'visitor-abc']);
    });
  });
});
