/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { containsText, isPresent, isUnsetOr } from './filter-kit';
import { userFilter } from './user-filter';

describe('userFilter', () => {
  it('hasPhone is a present, non-empty phone', () => {
    expect(userFilter.hasPhone).toEqual({ $and: [isPresent('phone'), { phone: { $ne: '' } }] });
  });

  it('smsReachable adds the opt-in flag to hasPhone', () => {
    expect(userFilter.smsReachable).toEqual({
      allowSmsNotifications: true,
      ...userFilter.hasPhone,
    });
  });

  it('notBanned is a ban flag that is off, or was never stored', () => {
    expect(userFilter.notBanned).toEqual(isUnsetOr('banned', false));
  });

  it('matching finds a term in the username or the email, read as text', () => {
    expect(userFilter.matching(' a.c ')).toEqual({
      $or: [{ username: containsText('a.c') }, { email: containsText('a.c') }],
    });
  });

  it.each([undefined, '', '   '])('matching finds everyone for the blank search %j', (search) => {
    expect(userFilter.matching(search)).toEqual({});
  });
});
