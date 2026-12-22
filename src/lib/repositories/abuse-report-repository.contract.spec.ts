/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { randomUUID } from 'node:crypto';

import { deleteRows, readRow } from '@/test-utils/contract-db/contract-database';
import { sampleSeeder } from '@/test-utils/contract-db/sample-rows';

import { AbuseReportRepository, type ReportedUserSummary } from './abuse-report-repository';

// Contract: the reports the moderators read and the rate limits count, on a
// real MongoDB. The listing has no scope, so each case searches for this
// spec's own users or keeps to them. Runs only under `pnpm run test:db`.

const prefix = `__contract:${randomUUID()}:`;
const { seed, removeSeeded } = sampleSeeder(prefix);
const HOUR = 3_600_000;
const JANUARY = new Date('2026-01-01T00:00:00.000Z');
const FEBRUARY = new Date('2026-02-01T00:00:00.000Z');
const MARCH = new Date('2026-03-01T00:00:00.000Z');

const users = { loud: '', quiet: '', spared: '', reporter: '' };
const GONE_USER = 'd4'.repeat(12);

const { countByReporter, countByReporterAndTarget, create, listReportedUsers } =
  AbuseReportRepository;

const idsOf = (rows: ReportedUserSummary[]): string[] => rows.map(({ userId }) => userId);

const report = (reportedUserId: string, createdAt: Date): Promise<string> =>
  seed('abuseReport', { reportedUserId, reporterId: users.reporter, createdAt });

beforeAll(async () => {
  users.reporter = await seed('user', { username: `${prefix}reporter` });
  users.loud = await seed('user', { username: `${prefix}Loud`, email: `${prefix}one@example.com` });
  users.quiet = await seed('user', { username: null, email: `${prefix}Quiet@example.com` });
  users.spared = await seed('user', { username: `${prefix}spared` });
  await seed('boardMember', { userId: users.loud, removedAt: JANUARY });
  await seed('boardMember', { userId: users.quiet, removedAt: null });

  await report(users.loud, JANUARY);
  await report(users.loud, FEBRUARY);
  await report(users.quiet, MARCH);
  await report(GONE_USER, MARCH);
  await report(users.loud, new Date());
});

afterAll(async () => {
  await deleteRows('abuseReport', { reporterId: [users.reporter, users.loud] });
  await removeSeeded();
});

describe('AbuseReportRepository (Docker Mongo contract)', () => {
  it('stores a report and answers it', async () => {
    const data = {
      reportedUserId: GONE_USER,
      reporterId: users.loud,
      reporterFingerprint: null,
    };

    const { id, createdAt, ...created } = await create(data);

    expect(created).toEqual(data);
    expect(await readRow('abuseReport', id, ['reporterId', 'createdAt'])).toEqual({
      reporterId: users.loud,
      createdAt,
    });
  });

  it('counts a reporter’s reports inside the window, of everyone and of one user', async () => {
    const window = { reporterId: users.reporter, sinceMs: HOUR };

    expect([
      await countByReporter(window),
      await countByReporterAndTarget({ ...window, reportedUserId: users.loud }),
      await countByReporterAndTarget({ ...window, reportedUserId: users.quiet }),
    ]).toEqual([1, 1, 0]);
  });

  it('answers one row for each reported user, the latest reported first', async () => {
    const [loud, quiet] = await listReportedUsers({ search: prefix });

    expect(loud).toEqual({
      userId: users.loud,
      username: `${prefix}Loud`,
      email: `${prefix}one@example.com`,
      reportCount: 3,
      latestReportedAt: expect.any(Date),
      removedFromBoard: true,
    });
    expect(quiet).toEqual({
      userId: users.quiet,
      username: null,
      email: `${prefix}Quiet@example.com`,
      reportCount: 1,
      latestReportedAt: MARCH,
      removedFromBoard: false,
    });
  });

  it('finds a reported user by username or email, whatever the case and the space around it', async () => {
    expect([
      idsOf(await listReportedUsers({ search: ` ${prefix}LOUD ` })),
      idsOf(await listReportedUsers({ search: `${prefix}quiet` })),
      await listReportedUsers({ search: `${prefix}spared` }),
    ]).toEqual([[users.loud], [users.quiet], []]);
  });

  it('lists every reported user who is stored when nothing is searched for', async () => {
    const found = idsOf(await listReportedUsers({ search: '  ' }));

    expect(
      [users.loud, users.quiet, users.spared, GONE_USER].map((id) => found.includes(id))
    ).toEqual([true, true, false, false]);
  });
});
