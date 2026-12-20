/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { Types } from 'mongoose';

import { fakeModel, fakeQuery, useFakeModels } from '@/test-utils/fake-data-model';

import { DownloadEventRepository } from './download-event-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const events = fakeModel();
const USER_ID = '507f1f77bcf86cd799439011';
const RELEASE_ID = '507f1f77bcf86cd799439012';
const startDate = new Date('2026-01-01T00:00:00.000Z');
const endDate = new Date('2026-12-31T00:00:00.000Z');
const BOTH_BOUNDS = { downloadedAt: { $gte: startDate, $lte: endDate } };

describe('DownloadEventRepository analytics', () => {
  const repository = new DownloadEventRepository();

  beforeEach(() => useFakeModels({ downloadEvent: events }));

  describe('getAnalyticsByRelease', () => {
    it('counts a release’s successful downloads per format, within the bounds', async () => {
      events.aggregate.mockReturnValueOnce(
        fakeQuery([
          { _id: 'MP3_320KBPS', count: 150 },
          { _id: 'FLAC', count: 75 },
        ])
      );

      const result = await repository.getAnalyticsByRelease(RELEASE_ID, { startDate, endDate });

      expect(result).toEqual([
        { formatType: 'MP3_320KBPS', count: 150 },
        { formatType: 'FLAC', count: 75 },
      ]);
      // A pipeline is not cast by the schema, so the release id goes in as stored.
      expect(events.aggregate.mock.calls).toEqual([
        [
          [
            {
              $match: {
                releaseId: new Types.ObjectId(RELEASE_ID),
                success: true,
                ...BOTH_BOUNDS,
              },
            },
            { $group: { _id: '$formatType', count: { $sum: 1 } } },
          ],
        ],
      ]);
    });

    it('answers no formats for a release with no downloads', async () => {
      events.aggregate.mockReturnValueOnce(fakeQuery([]));

      expect(await repository.getAnalyticsByRelease(RELEASE_ID)).toEqual([]);
      expect(events.aggregate.mock.calls[0]?.[0]?.[0]).toEqual({
        $match: { releaseId: new Types.ObjectId(RELEASE_ID), success: true },
      });
    });

    it('refuses a malformed release id as a VALIDATION DataError, reading nothing', async () => {
      await expect(repository.getAnalyticsByRelease('release-abc123')).rejects.toMatchObject({
        name: 'DataError',
        code: 'VALIDATION',
      });
      expect(events.aggregate.mock.calls).toEqual([]);
    });
  });

  describe('getAnalyticsByUser', () => {
    it('counts a user’s successful downloads', async () => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(42));

      expect(await repository.getAnalyticsByUser(USER_ID)).toEqual({ totalDownloads: 42 });
      expect(events.countDocuments.mock.calls).toEqual([[{ userId: USER_ID, success: true }]]);
    });

    it('counts within the bounds when given', async () => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(10));

      await repository.getAnalyticsByUser(USER_ID, { startDate, endDate });

      expect(events.countDocuments.mock.calls).toEqual([
        [{ userId: USER_ID, success: true, ...BOTH_BOUNDS }],
      ]);
    });
  });

  describe('getUniqueUsers', () => {
    const DISTINCT_USERS = { releaseId: RELEASE_ID, success: true, userId: { $ne: null } };

    it('counts the distinct users of a release’s successful downloads', async () => {
      events.distinct.mockReturnValueOnce(fakeQuery([USER_ID, '507f1f77bcf86cd799439014']));

      expect(await repository.getUniqueUsers(RELEASE_ID)).toBe(2);
      expect(events.distinct.mock.calls).toEqual([['userId', DISTINCT_USERS]]);
    });

    it('answers 0 for a release with no downloads', async () => {
      events.distinct.mockReturnValueOnce(fakeQuery([]));

      expect(await repository.getUniqueUsers(RELEASE_ID)).toBe(0);
    });

    it('counts within the bounds when given', async () => {
      events.distinct.mockReturnValueOnce(fakeQuery([USER_ID]));

      expect(await repository.getUniqueUsers(RELEASE_ID, { startDate, endDate })).toBe(1);
      expect(events.distinct.mock.calls).toEqual([
        ['userId', { ...DISTINCT_USERS, ...BOTH_BOUNDS }],
      ]);
    });
  });

  describe('getTotalDownloads', () => {
    it('counts a release’s successful downloads', async () => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(500));

      expect(await repository.getTotalDownloads(RELEASE_ID)).toBe(500);
      expect(events.countDocuments.mock.calls).toEqual([
        [{ releaseId: RELEASE_ID, success: true }],
      ]);
    });

    it('answers 0 for a release with no downloads', async () => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(0));

      expect(await repository.getTotalDownloads(RELEASE_ID)).toBe(0);
    });

    it.each([
      ['both bounds', { startDate, endDate }, BOTH_BOUNDS],
      ['a start alone', { startDate }, { downloadedAt: { $gte: startDate } }],
      ['an end alone', { endDate }, { downloadedAt: { $lte: endDate } }],
    ])('counts within %s', async (_, range, bounds) => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(25));

      expect(await repository.getTotalDownloads(RELEASE_ID, range)).toBe(25);
      expect(events.countDocuments.mock.calls).toEqual([
        [{ releaseId: RELEASE_ID, success: true, ...bounds }],
      ]);
    });
  });
});
