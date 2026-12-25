/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { fakeModel, fakeQuery, NO_SERVER, useFakeModels } from '@/test-utils/fake-data-model';

import { containsText } from './_internal/filter-kit';
import { AbuseReportRepository } from './abuse-report-repository';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/mongoose', () => ({ dataModel: vi.fn(), dataConnection: vi.fn() }));

const REPORTER = 'a'.repeat(24);
const TARGET = 'b'.repeat(24);
const [ALICE, BOB, CY] = ['1', '2', '3'].map((digit) => digit.repeat(24));
const MAY = new Date('2026-05-01T00:00:00Z');
const LATER = new Date('2026-05-10T00:00:00Z');

const reports = fakeModel();
const users = fakeModel();
const members = fakeModel();

const userNamed = (_id: string, name: string): object => ({
  _id,
  username: name,
  email: `${name}@example.com`,
});

/** Have the reports group as these, about these users, with these board members. */
const stored = (groups: object[], people: object[] = [], removals: object[] = []): void => {
  reports.aggregate.mockResolvedValueOnce(groups);
  users.find.mockReturnValueOnce(fakeQuery(people));
  members.find.mockReturnValueOnce(fakeQuery(removals));
};

beforeEach(() => {
  useFakeModels({ abuseReport: reports, user: users, boardMember: members });
});

describe('AbuseReportRepository.create', () => {
  it.each(['fp-1', null])(
    'persists the reporter and target ids and the fingerprint %s',
    async (reporterFingerprint) => {
      const data = { reportedUserId: TARGET, reporterId: REPORTER, reporterFingerprint };
      reports.create.mockResolvedValueOnce({
        toObject: () => ({ _id: ALICE, ...data, createdAt: MAY }),
      });

      expect(await AbuseReportRepository.create(data)).toEqual({
        id: ALICE,
        ...data,
        createdAt: MAY,
      });
      expect(reports.create.mock.calls).toEqual([[data]]);
    }
  );
});

describe('AbuseReportRepository counts', () => {
  const NOW = new Date('2026-05-14T00:00:00Z').getTime();

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  it('counts reports inside the rolling window for a specific reporter/target pair', async () => {
    reports.countDocuments.mockReturnValueOnce(fakeQuery(2));

    const count = await AbuseReportRepository.countByReporterAndTarget({
      reporterId: REPORTER,
      reportedUserId: TARGET,
      sinceMs: 60_000,
    });

    expect(count).toBe(2);
    expect(reports.countDocuments.mock.calls).toEqual([
      [
        {
          reporterId: REPORTER,
          reportedUserId: TARGET,
          createdAt: { $gte: new Date(NOW - 60_000) },
        },
      ],
    ]);
  });

  it('counts all reports made by a single reporter inside the window', async () => {
    reports.countDocuments.mockReturnValueOnce(fakeQuery(5));

    const count = await AbuseReportRepository.countByReporter({
      reporterId: REPORTER,
      sinceMs: 3_600_000,
    });

    expect(count).toBe(5);
    expect(reports.countDocuments.mock.calls).toEqual([
      [{ reporterId: REPORTER, createdAt: { $gte: new Date(NOW - 3_600_000) } }],
    ]);
  });

  it('fails as an UNAVAILABLE DataError when no database server can be reached', async () => {
    reports.countDocuments.mockReturnValueOnce(fakeQuery(null, NO_SERVER));

    await expect(
      AbuseReportRepository.countByReporter({ reporterId: REPORTER, sinceMs: 3_600_000 })
    ).rejects.toMatchObject({ name: 'DataError', code: 'UNAVAILABLE' });
  });
});

describe('AbuseReportRepository.listReportedUsers', () => {
  const PROJECTION = { _id: 1, username: 1, email: 1 };

  it('returns [] when no reports exist (skips the user lookup)', async () => {
    reports.aggregate.mockResolvedValueOnce([]);

    expect(await AbuseReportRepository.listReportedUsers({})).toEqual([]);
    expect(users.find).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing is searched for', undefined],
    ['the search is blank', '   '],
  ])('groups the reports of all time, about anyone, when %s', async (_, search) => {
    stored([{ _id: ALICE, reportCount: 1, latestReportedAt: MAY }]);

    await AbuseReportRepository.listReportedUsers({ search });

    expect(reports.aggregate.mock.calls).toEqual([
      [
        [
          {
            $group: {
              _id: '$reportedUserId',
              reportCount: { $sum: 1 },
              latestReportedAt: { $max: '$createdAt' },
            },
          },
        ],
      ],
    ]);
    expect(users.find.mock.calls).toEqual([[{ _id: { $in: [ALICE] } }, PROJECTION]]);
  });

  it('keeps to the reported users whose username or email holds the search term', async () => {
    stored([{ _id: ALICE, reportCount: 1, latestReportedAt: MAY }]);

    await AbuseReportRepository.listReportedUsers({ search: '  SPAM  ' });

    expect(users.find.mock.calls).toEqual([
      [
        {
          _id: { $in: [ALICE] },
          $or: [{ username: containsText('SPAM') }, { email: containsText('SPAM') }],
        },
        PROJECTION,
      ],
    ]);
  });

  it('joins each group to its user and sorts the newest report first', async () => {
    stored(
      [
        { _id: ALICE, reportCount: 3, latestReportedAt: MAY },
        { _id: BOB, reportCount: 1, latestReportedAt: LATER },
      ],
      [userNamed(ALICE, 'alice'), userNamed(BOB, 'bob')]
    );

    const rows = await AbuseReportRepository.listReportedUsers({});

    expect(rows).toEqual([
      {
        userId: BOB,
        username: 'bob',
        email: 'bob@example.com',
        reportCount: 1,
        latestReportedAt: LATER,
        removedFromBoard: false,
      },
      {
        userId: ALICE,
        username: 'alice',
        email: 'alice@example.com',
        reportCount: 3,
        latestReportedAt: MAY,
        removedFromBoard: false,
      },
    ]);
  });

  it('says who has been removed from the message board, asking for nothing more', async () => {
    stored(
      [ALICE, BOB, CY].map((_id) => ({ _id, reportCount: 1, latestReportedAt: MAY })),
      [userNamed(ALICE, 'alice'), userNamed(BOB, 'bob'), userNamed(CY, 'cy')],
      [{ userId: ALICE }]
    );

    const rows = await AbuseReportRepository.listReportedUsers({});

    expect(
      Object.fromEntries(rows.map(({ userId, removedFromBoard }) => [userId, removedFromBoard]))
    ).toEqual({ [ALICE]: true, [BOB]: false, [CY]: false });
    expect(members.find.mock.calls).toEqual([
      [{ userId: { $in: [ALICE, BOB, CY] }, removedAt: { $ne: null } }, { userId: 1 }],
    ]);
  });

  it('drops grouped rows whose user is missing (deleted user)', async () => {
    stored(
      [
        { _id: ALICE, reportCount: 1, latestReportedAt: MAY },
        { _id: BOB, reportCount: 9, latestReportedAt: LATER },
      ],
      [userNamed(ALICE, 'alice')]
    );

    const rows = await AbuseReportRepository.listReportedUsers({});

    expect(rows.map(({ userId }) => userId)).toEqual([ALICE]);
  });

  it('falls back to epoch-0 when a group has no createdAt', async () => {
    stored([{ _id: ALICE, reportCount: 1, latestReportedAt: null }], [userNamed(ALICE, 'alice')]);

    const [row] = await AbuseReportRepository.listReportedUsers({});

    expect(row?.latestReportedAt).toEqual(new Date(0));
  });
});
