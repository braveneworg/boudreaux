/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, useFakeModels, type FakeQuery } from '@/test-utils/fake-data-model';

import { DownloadEventRepository } from './download-event-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const events = fakeModel();
const USER_ID = '507f1f77bcf86cd799439011';
const RELEASE_ID = '507f1f77bcf86cd799439012';
const EVENT_ID = '507f1f77bcf86cd799439013';
const STAMP = new Date('2026-05-07T00:00:00.000Z');
const LOGGED = {
  userId: USER_ID,
  releaseId: RELEASE_ID,
  formatType: 'MP3_320KBPS' as const,
  success: true,
  ipAddress: '192.168.1.1',
  userAgent: 'Mozilla/5.0',
};

/** The event `create` stores, as its document reads back. */
const createAnswers = (fields: Record<string, unknown> = {}): void => {
  events.create.mockResolvedValueOnce({
    toObject: () => ({ _id: EVENT_ID, downloadedAt: STAMP, createdAt: STAMP, ...fields }),
  });
};

describe('DownloadEventRepository', () => {
  const repository = new DownloadEventRepository();

  beforeEach(() => useFakeModels({ downloadEvent: events }));

  describe('logDownloadEvent', () => {
    it('stores a successful download, its unset optional fields as null, and returns it', async () => {
      const stored = { ...LOGGED, visitorId: null, errorCode: null, mode: null };
      createAnswers(stored);

      const result = await repository.logDownloadEvent(LOGGED);

      expect(events.create.mock.calls).toEqual([[stored]]);
      expect(result).toEqual({ id: EVENT_ID, ...stored, downloadedAt: STAMP, createdAt: STAMP });
    });

    it('records which rules the download ran under', async () => {
      createAnswers({ mode: 'free' });

      await repository.logDownloadEvent({ ...LOGGED, mode: 'free' });

      expect(events.create.mock.calls[0]?.[0]).toMatchObject({ mode: 'free' });
    });

    it('stores a failed download with its error code', async () => {
      createAnswers({ success: false, errorCode: 'QUOTA_EXCEEDED' });

      const result = await repository.logDownloadEvent({
        ...LOGGED,
        success: false,
        errorCode: 'QUOTA_EXCEEDED',
      });

      expect(events.create.mock.calls[0]?.[0]).toMatchObject({
        success: false,
        errorCode: 'QUOTA_EXCEEDED',
      });
      expect([result.success, result.errorCode]).toEqual([false, 'QUOTA_EXCEEDED']);
    });

    it('stores a download with no user (unauthenticated)', async () => {
      createAnswers({ userId: null, visitorId: 'visitor-abc' });

      const result = await repository.logDownloadEvent({
        ...LOGGED,
        userId: null,
        visitorId: 'visitor-abc',
      });

      expect(events.create.mock.calls[0]?.[0]).toMatchObject({
        userId: null,
        visitorId: 'visitor-abc',
      });
      expect(result.userId).toBeNull();
    });

    it('fails as a DataError when the write fails', async () => {
      events.create.mockRejectedValueOnce(new Error('connection lost'));

      await expect(repository.logDownloadEvent(LOGGED)).rejects.toMatchObject({
        name: 'DataError',
      });
    });
  });

  describe('countFreeDownloadsInWindow', () => {
    const windowStart = STAMP;
    const oldest = new Date('2026-05-07T01:23:45.000Z');
    /** The free-window filter, keyed by `identity`. */
    const inWindow = (identity: object): object => ({
      ...identity,
      releaseId: RELEASE_ID,
      success: true,
      mode: 'free',
      downloadedAt: { $gte: windowStart },
    });

    /** The window holds `count` events, the oldest at `downloadedAt`. */
    const windowHolds = (count: number, downloadedAt: Date | null): FakeQuery => {
      events.countDocuments.mockReturnValueOnce(fakeQuery(count));
      const oldestRead = fakeQuery(downloadedAt && { _id: EVENT_ID, downloadedAt });
      events.findOne.mockReturnValueOnce(oldestRead);
      return oldestRead;
    };

    it('counts a visitor’s successful free downloads from the window start, with the oldest', async () => {
      const oldestRead = windowHolds(2, oldest);

      const result = await repository.countFreeDownloadsInWindow({
        visitorId: 'visitor-abc',
        releaseId: RELEASE_ID,
        windowStart,
      });

      const filter = inWindow({ visitorId: 'visitor-abc' });
      expect(result).toEqual({ count: 2, oldestInWindow: oldest });
      expect(events.countDocuments.mock.calls).toEqual([[filter]]);
      expect(events.findOne.mock.calls).toEqual([[filter, { downloadedAt: 1 }]]);
      expect(oldestRead.chain).toEqual([['sort', { downloadedAt: 1 }], ['lean']]);
    });

    it('uses $gte, so an event at exactly the window start counts', async () => {
      windowHolds(1, windowStart);

      const result = await repository.countFreeDownloadsInWindow({
        visitorId: 'visitor-abc',
        releaseId: RELEASE_ID,
        windowStart,
      });

      expect(result).toEqual({ count: 1, oldestInWindow: windowStart });
      expect(events.countDocuments.mock.calls[0]?.[0]).toMatchObject({
        downloadedAt: { $gte: windowStart },
      });
    });

    it('answers a count of 0 and no oldest when no event matches', async () => {
      windowHolds(0, null);

      expect(
        await repository.countFreeDownloadsInWindow({
          visitorId: 'visitor-abc',
          releaseId: RELEASE_ID,
          windowStart,
        })
      ).toEqual({ count: 0, oldestInWindow: null });
    });

    it('unions several visitor ids', async () => {
      windowHolds(3, oldest);

      const result = await repository.countFreeDownloadsInWindow({
        visitorIds: ['visitor-a', 'visitor-b'],
        releaseId: RELEASE_ID,
        windowStart,
      });

      expect(result).toEqual({ count: 3, oldestInWindow: oldest });
      expect(events.countDocuments.mock.calls).toEqual([
        [inWindow({ visitorId: { $in: ['visitor-a', 'visitor-b'] } })],
      ]);
    });

    it('answers none without reading when the visitor ids are empty', async () => {
      const result = await repository.countFreeDownloadsInWindow({
        visitorIds: [],
        releaseId: RELEASE_ID,
        windowStart,
      });

      expect(result).toEqual({ count: 0, oldestInWindow: null });
      expect([events.countDocuments.mock.calls, events.findOne.mock.calls]).toEqual([[], []]);
    });

    it('counts a user’s downloads by the user', async () => {
      windowHolds(1, oldest);

      await repository.countFreeDownloadsInWindow({
        userId: USER_ID,
        releaseId: RELEASE_ID,
        windowStart,
      });

      expect(events.countDocuments.mock.calls).toEqual([[inWindow({ userId: USER_ID })]]);
    });

    it('counts only successful downloads', async () => {
      windowHolds(0, null);

      await repository.countFreeDownloadsInWindow({
        visitorId: 'visitor-abc',
        releaseId: RELEASE_ID,
        windowStart,
      });

      expect(events.countDocuments.mock.calls[0]?.[0]).toMatchObject({ success: true });
    });
  });
});
