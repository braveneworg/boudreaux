/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { SmsBlastRepository } from './sms-blast-repository';

// Contract: the SMS blast history on a real MongoDB. The listing and the
// count have no scope, so the rows they are asked about are sent in years no
// other row is. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const SENDER_ID = 'b2'.repeat(12);
const inYear = (year: number): Date => new Date(Date.UTC(year, 0, 1));

let newest = '';
let middle = '';

beforeAll(async () => {
  middle = await seed('smsBlast', { createdAt: inYear(3002) });
  newest = await seed('smsBlast', { createdAt: inYear(3003) });
  await seed('smsBlast', { createdAt: inYear(3001) });
});

afterAll(async () => {
  await deleteRows('smsBlast', { message: { startsWith: `${prefix}made:` } });
  await removeSeeded();
});

describe('SmsBlastRepository (Docker Mongo contract)', () => {
  it('stores a blast and answers it as it is stored', async () => {
    const data = {
      message: `${prefix}made:one`,
      sentById: SENDER_ID,
      sentByEmail: 'admin@example.com',
      recipientCount: 10,
      sentCount: 9,
      failedCount: 1,
    };

    const { id, createdAt, ...created } = await SmsBlastRepository.create(data);

    expect(created).toEqual(data);
    expect(await readRow('smsBlast', id, ['message', 'sentCount', 'createdAt'])).toEqual({
      message: data.message,
      sentCount: 9,
      createdAt,
    });
  });

  it('lists the newest first, as many as asked for', async () => {
    const recent = await SmsBlastRepository.findRecent(2);

    expect(recent.map(({ id }) => id)).toEqual([newest, middle]);
  });

  it('answers whole blasts, and none when none are asked for', async () => {
    expect(await SmsBlastRepository.findRecent(1)).toEqual([
      {
        id: newest,
        message: expect.stringContaining(prefix),
        sentById: expect.any(String),
        sentByEmail: expect.any(String),
        recipientCount: expect.any(Number),
        sentCount: expect.any(Number),
        failedCount: expect.any(Number),
        createdAt: inYear(3003),
      },
    ]);
    expect(await SmsBlastRepository.findRecent(0)).toEqual([]);
  });

  it('counts those sent after a moment, and not one sent at it', async () => {
    expect(await SmsBlastRepository.countSince(inYear(3001))).toBe(2);
  });

  it('counts every blast when there is no moment to count from', async () => {
    expect(await SmsBlastRepository.countSince(null)).toBeGreaterThanOrEqual(3);
  });
});
