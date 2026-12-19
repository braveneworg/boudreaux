/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
import {
  REPORTED_USERS_PAGE_SIZE,
  REPORTED_USERS_SEARCH_MAX,
  reportedUsersQuerySchema,
  reportedUsersResponseSchema,
  submitAbuseReportSchema,
} from './abuse-report-schema';

describe('submitAbuseReportSchema', () => {
  it('accepts a trimmed username', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '  alice  ' });
    expect(result.success).toBe(true);
    const data = result.success ? result.data : null;
    expect(data?.reportedUsername).toBe('alice');
  });

  it('rejects an empty string', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '' });
    expect(result.success).toBe(false);
  });

  it('rejects whitespace-only input', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: '   ' });
    expect(result.success).toBe(false);
  });

  // The report accepts every username the change form can create: one
  // shared limit, so a long username is no longer unreportable.
  it('accepts a username at the shared maximum', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: 'a'.repeat(100) });
    expect(result.success).toBe(true);
  });

  it('rejects a username past the shared maximum', () => {
    const result = submitAbuseReportSchema.safeParse({ reportedUsername: 'a'.repeat(101) });
    expect(result.success).toBe(false);
  });
});

describe('reportedUsersQuerySchema', () => {
  it('asks for the first page when the address says nothing', () => {
    expect(reportedUsersQuerySchema.parse({})).toEqual({
      skip: 0,
      take: REPORTED_USERS_PAGE_SIZE,
    });
  });

  it('reads the numbers of an address, which arrive as text, and trims the search', () => {
    expect(reportedUsersQuerySchema.parse({ search: ' spam ', skip: '48', take: '10' })).toEqual({
      search: 'spam',
      skip: 48,
      take: 10,
    });
  });

  it('accepts a search as long as the search box holds', () => {
    const search = 'a'.repeat(REPORTED_USERS_SEARCH_MAX);

    expect(reportedUsersQuerySchema.safeParse({ search }).success).toBe(true);
  });

  it('refuses a longer search', () => {
    const search = 'a'.repeat(REPORTED_USERS_SEARCH_MAX + 1);

    expect(reportedUsersQuerySchema.safeParse({ search }).success).toBe(false);
  });

  it.each([
    ['a start before the first row', { skip: '-1' }],
    ['a start that is not a whole number', { skip: '1.5' }],
    ['a page of nothing', { take: '0' }],
    ['a page of more than a hundred', { take: '101' }],
    ['a page size that is not a number', { take: 'many' }],
  ])('refuses %s', (_what, query) => {
    expect(reportedUsersQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('reportedUsersResponseSchema', () => {
  const row = {
    userId: 'u1',
    username: null,
    email: 'someone@example.com',
    reportCount: 2,
    latestReportedAt: '2026-12-01T10:00:00.000Z',
    removedFromBoard: false,
  };

  it('accepts a page of reported users and where the next one starts', () => {
    const page = { rows: [row], nextSkip: 24 };

    expect(reportedUsersResponseSchema.parse(page)).toEqual(page);
  });

  it('refuses a row that does not say whether they are removed from the board', () => {
    const { removedFromBoard: _removedFromBoard, ...withoutIt } = row;

    expect(
      reportedUsersResponseSchema.safeParse({ rows: [withoutIt], nextSkip: null }).success
    ).toBe(false);
  });
});
