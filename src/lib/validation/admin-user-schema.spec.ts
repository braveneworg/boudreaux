/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  ADMIN_USERS_PAGE_SIZE,
  ADMIN_USERS_SEARCH_MAX,
  adminUsersQuerySchema,
  adminUsersResponseSchema,
  makeUserAdminInputSchema,
} from './admin-user-schema';

const USER_ID = 'a'.repeat(24);

describe('adminUsersQuerySchema', () => {
  it('reads an empty query as the first page, of the usual length', () => {
    expect(adminUsersQuerySchema.parse({})).toEqual({ skip: 0, take: ADMIN_USERS_PAGE_SIZE });
  });

  it('reads the numbers of an address as numbers, and trims the search', () => {
    expect(adminUsersQuerySchema.parse({ search: '  ali ', skip: '24', take: '10' })).toEqual({
      search: 'ali',
      skip: 24,
      take: 10,
    });
  });

  it.each([
    ['a negative start', { skip: '-1' }],
    ['a start that is no whole number', { skip: '1.5' }],
    ['a page of none', { take: '0' }],
    ['a page of more than a hundred', { take: '101' }],
    ['a search longer than its box holds', { search: 'a'.repeat(ADMIN_USERS_SEARCH_MAX + 1) }],
  ])('refuses %s', (_, query) => {
    expect(adminUsersQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('adminUsersResponseSchema', () => {
  const row = {
    userId: USER_ID,
    username: null,
    email: 'a@b.co',
    isAdmin: false,
    isBanned: false,
    joinedAt: '2026-01-01T00:00:00.000Z',
  };

  it('accepts a page of users and where the next one starts', () => {
    expect(adminUsersResponseSchema.parse({ rows: [row], nextSkip: 24 })).toEqual({
      rows: [row],
      nextSkip: 24,
    });
  });

  it('refuses a row that does not say whether the user is an admin', () => {
    const { isAdmin: _isAdmin, ...withoutRole } = row;

    expect(
      adminUsersResponseSchema.safeParse({ rows: [withoutRole], nextSkip: null }).success
    ).toBe(false);
  });
});

describe('makeUserAdminInputSchema', () => {
  it('accepts the id of a user', () => {
    expect(makeUserAdminInputSchema.parse({ userId: USER_ID })).toEqual({ userId: USER_ID });
  });

  it.each([
    ['no id', {}],
    ['an id that is no ObjectId', { userId: 'alice' }],
    ['a filter in place of an id', { userId: { $ne: null } }],
  ])('refuses %s', (_, input) => {
    expect(makeUserAdminInputSchema.safeParse(input).success).toBe(false);
  });

  it('drops a role sent with the id: the action grants one role and no other', () => {
    expect(makeUserAdminInputSchema.parse({ userId: USER_ID, role: 'owner' })).toEqual({
      userId: USER_ID,
    });
  });
});
