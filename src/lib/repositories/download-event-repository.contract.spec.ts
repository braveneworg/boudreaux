/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { ObjectId } from 'mongodb';

import { deleteRows, readDocument } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { DownloadEventRepository } from './download-event-repository';

// Contract: download events on a real MongoDB. The analytics count only
// successful downloads, each date bound inclusive; unique users leave out
// a download with no user, stored as null or not at all. The free window
// counts successful free-mode downloads from its start, inclusive, across a
// visitor's ids. Each case has a release of its own. Runs only under
// `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const repository = new DownloadEventRepository();
const releases: string[] = [];
const at = (day: number): Date => new Date(Date.UTC(2026, 0, day));

const releaseOfItsOwn = (): string => {
  const releaseId = new ObjectId().toHexString();
  releases.push(releaseId);
  return releaseId;
};

const event = (releaseId: string, fields: Record<string, unknown> = {}): Promise<string> =>
  seed('downloadEvent', { releaseId, formatType: 'FLAC', success: true, ...fields });

afterAll(async () => {
  await deleteRows('downloadEvent', { releaseId: releases });
  await removeSeeded();
});

describe('DownloadEventRepository analytics (Docker Mongo contract)', () => {
  it('counts successful downloads per format, and in all, within inclusive bounds', async () => {
    const releaseId = releaseOfItsOwn();
    await event(releaseId, { formatType: 'FLAC', downloadedAt: at(1) });
    await event(releaseId, { formatType: 'FLAC', downloadedAt: at(3) });
    await event(releaseId, { formatType: 'MP3_320KBPS', downloadedAt: at(2) });
    await event(releaseId, { formatType: 'WAV', downloadedAt: at(4) });
    await event(releaseId, { formatType: 'FLAC', downloadedAt: at(2), success: false });
    const within = { startDate: at(1), endDate: at(3) };

    const byFormat = await repository.getAnalyticsByRelease(releaseId, within);

    expect({
      byFormat: [...byFormat].sort((a, b) => a.formatType.localeCompare(b.formatType)),
      total: await repository.getTotalDownloads(releaseId, within),
      ever: await repository.getTotalDownloads(releaseId),
      fromDay2: await repository.getTotalDownloads(releaseId, { startDate: at(2) }),
      toDay2: await repository.getTotalDownloads(releaseId, { endDate: at(2) }),
    }).toEqual({
      byFormat: [
        { formatType: 'FLAC', count: 2 },
        { formatType: 'MP3_320KBPS', count: 1 },
      ],
      total: 3,
      ever: 4,
      fromDay2: 3,
      toDay2: 2,
    });
  });

  it('counts each user once, and no download without a user', async () => {
    const releaseId = releaseOfItsOwn();
    const [first, second] = [new ObjectId().toHexString(), new ObjectId().toHexString()];
    await event(releaseId, { userId: first });
    await event(releaseId, { userId: first });
    await event(releaseId, { userId: second });
    await event(releaseId, { userId: new ObjectId().toHexString(), success: false });
    await event(releaseId, { userId: null, visitorId: `${prefix}v1` });
    await event(releaseId, { userId: undefined, visitorId: `${prefix}v2` });

    expect(await repository.getUniqueUsers(releaseId)).toBe(2);
  });

  it('counts a user’s successful downloads within inclusive bounds', async () => {
    const releaseId = releaseOfItsOwn();
    const userId = new ObjectId().toHexString();
    await event(releaseId, { userId, downloadedAt: at(1) });
    await event(releaseId, { userId, downloadedAt: at(5) });
    await event(releaseId, { userId, downloadedAt: at(3), success: false });

    expect([
      await repository.getAnalyticsByUser(userId),
      await repository.getAnalyticsByUser(userId, { startDate: at(1), endDate: at(4) }),
    ]).toEqual([{ totalDownloads: 2 }, { totalDownloads: 1 }]);
  });
});

describe('DownloadEventRepository free window (Docker Mongo contract)', () => {
  it('counts successful free downloads from the window start, inclusive, with the oldest', async () => {
    const releaseId = releaseOfItsOwn();
    const visitorId = `${prefix}${randomUUID()}`;
    const counted = { visitorId, userId: undefined, mode: 'free' };
    await event(releaseId, { ...counted, downloadedAt: at(1) });
    await event(releaseId, { ...counted, downloadedAt: at(10) });
    await event(releaseId, { ...counted, downloadedAt: at(11) });
    await event(releaseId, { ...counted, downloadedAt: at(12), success: false });
    await event(releaseId, { ...counted, downloadedAt: at(12), mode: 'paid' });
    await event(releaseId, { ...counted, downloadedAt: at(12), mode: undefined });

    expect(
      await repository.countFreeDownloadsInWindow({ releaseId, windowStart: at(10), visitorId })
    ).toEqual({ count: 2, oldestInWindow: at(10) });
  });

  it('counts across a visitor’s ids, or a user’s, and answers none with no oldest', async () => {
    const releaseId = releaseOfItsOwn();
    const [cookie, fingerprint] = [`${prefix}${randomUUID()}`, `${prefix}${randomUUID()}`];
    const userId = new ObjectId().toHexString();
    await event(releaseId, {
      visitorId: cookie,
      userId: undefined,
      mode: 'free',
      downloadedAt: at(3),
    });
    await event(releaseId, {
      visitorId: fingerprint,
      userId: undefined,
      mode: 'free',
      downloadedAt: at(2),
    });
    await event(releaseId, { userId, mode: 'free', downloadedAt: at(4) });
    const window = { releaseId, windowStart: at(1) };

    expect([
      await repository.countFreeDownloadsInWindow({ ...window, visitorIds: [cookie, fingerprint] }),
      await repository.countFreeDownloadsInWindow({ ...window, userId }),
      await repository.countFreeDownloadsInWindow({ ...window, visitorIds: [] }),
      await repository.countFreeDownloadsInWindow({ ...window, visitorId: `${prefix}none` }),
    ]).toEqual([
      { count: 2, oldestInWindow: at(2) },
      { count: 1, oldestInWindow: at(4) },
      { count: 0, oldestInWindow: null },
      { count: 0, oldestInWindow: null },
    ]);
  });
});

describe('DownloadEventRepository.logDownloadEvent (Docker Mongo contract)', () => {
  it('stores the event, its unset optional fields as null, and returns the row', async () => {
    const releaseId = releaseOfItsOwn();
    const userId = new ObjectId().toHexString();

    const logged = await repository.logDownloadEvent({
      userId,
      releaseId,
      formatType: 'FLAC',
      success: true,
      ipAddress: '127.0.0.1',
      userAgent: 'contract',
    });
    const stored = await readDocument('downloadEvent', logged.id);

    expect({
      logged,
      stored: {
        userId: String(stored?.userId),
        releaseId: String(stored?.releaseId),
        visitorId: stored?.visitorId,
        errorCode: stored?.errorCode,
        mode: stored?.mode,
      },
    }).toEqual({
      logged: {
        id: logged.id,
        userId,
        visitorId: null,
        releaseId,
        formatType: 'FLAC',
        success: true,
        errorCode: null,
        mode: null,
        ipAddress: '127.0.0.1',
        userAgent: 'contract',
        downloadedAt: expect.any(Date),
        createdAt: expect.any(Date),
      },
      stored: { userId, releaseId, visitorId: null, errorCode: null, mode: null },
    });
  });
});
