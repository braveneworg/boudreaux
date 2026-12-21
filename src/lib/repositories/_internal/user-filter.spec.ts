/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isPresent } from './filter-kit';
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
});
