/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, findRowIds, readDocument } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';
import type { DownloadSubject } from '@/types/download-subject';

import { UserDownloadQuotaRepository } from './user-download-quota-repository';

// Contract: a free-download quota on a real MongoDB. A subject is a user or
// a visitor, and its row is keyed by that one field alone: the other is
// never written, so the sparse unique index on it is not filled with nulls.
// A first download stores the row, a later one appends and moves its update
// stamp. Each case has a subject of its own. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const repository = new UserDownloadQuotaRepository();
const users: string[] = [];
const visitors: string[] = [];
const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');

const userOfItsOwn = async (): Promise<Extract<DownloadSubject, { kind: 'user' }>> => {
  const userId = await seed('user', {});
  users.push(userId);
  return { kind: 'user', userId };
};

const visitorOfItsOwn = (): DownloadSubject => {
  const visitorId = `${prefix}${randomUUID()}`;
  visitors.push(visitorId);
  return { kind: 'guest', visitorId };
};

/** The subject's row, stored with `releaseIds` and stamped long ago. */
const storedQuota = async (subject: DownloadSubject, releaseIds: string[]): Promise<string> =>
  seed('userDownloadQuota', {
    userId: subject.kind === 'user' ? subject.userId : undefined,
    visitorId: subject.kind === 'guest' ? subject.visitorId : undefined,
    uniqueReleaseIds: releaseIds,
    createdAt: LONG_AGO,
    updatedAt: LONG_AGO,
  });

const quotaIdsOf = (subject: DownloadSubject): Promise<string[]> =>
  findRowIds(
    'userDownloadQuota',
    subject.kind === 'user' ? { userId: subject.userId } : { visitorId: subject.visitorId }
  );

afterAll(async () => {
  await deleteRows('userDownloadQuota', { userId: users });
  await deleteRows('userDownloadQuota', { visitorId: visitors });
  await removeSeeded();
});

describe('UserDownloadQuotaRepository (Docker Mongo contract)', () => {
  it.each([
    ['user', userOfItsOwn],
    ['visitor', async () => visitorOfItsOwn()],
  ])('reads a %s’s release ids, and none for a subject with no row', async (_, subjectOf) => {
    const [taken, fresh] = [await subjectOf(), await subjectOf()];
    await storedQuota(taken, ['r1', 'r2']);

    expect([
      await repository.findReleaseIds(taken),
      await repository.findReleaseIds(fresh),
    ]).toEqual([['r1', 'r2'], []]);
  });

  it('stores a user’s first download keyed by the user alone, and returns the row', async () => {
    const subject = await userOfItsOwn();

    const quota = await repository.addUniqueRelease(subject, 'r1');
    const [id] = await quotaIdsOf(subject);

    expect(quota).toEqual({
      id,
      userId: subject.userId,
      visitorId: null,
      uniqueReleaseIds: ['r1'],
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(Object.keys((await readDocument('userDownloadQuota', String(id))) ?? {})).not.toContain(
      'visitorId'
    );
  });

  it('stores a visitor’s first download keyed by the visitor alone', async () => {
    const subject = visitorOfItsOwn();

    const quota = await repository.addUniqueRelease(subject, 'r1');
    const document = await readDocument('userDownloadQuota', quota.id);

    expect([quota.userId, quota.uniqueReleaseIds, Object.keys(document ?? {})]).toEqual([
      null,
      ['r1'],
      expect.not.arrayContaining(['userId']),
    ]);
  });

  it.each([
    ['user', userOfItsOwn],
    ['visitor', async () => visitorOfItsOwn()],
  ])(
    'appends to a %s’s row and moves its update stamp, storing no second row',
    async (_, subjectOf) => {
      const subject = await subjectOf();
      const id = await storedQuota(subject, ['r1']);

      const quota = await repository.addUniqueRelease(subject, 'r2');

      expect({
        ids: await quotaIdsOf(subject),
        releases: quota.uniqueReleaseIds,
        created: quota.createdAt,
        updatedLater: quota.updatedAt > LONG_AGO,
      }).toEqual({ ids: [id], releases: ['r1', 'r2'], created: LONG_AGO, updatedLater: true });
    }
  );
});
