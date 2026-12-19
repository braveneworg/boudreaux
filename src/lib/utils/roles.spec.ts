/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isAdminRole } from './roles';

describe('isAdminRole', () => {
  it('passes the admin role', () => {
    expect(isAdminRole('admin')).toBe(true);
  });

  it.each(['manager', 'user', 'Admin', '', null, undefined])('refuses %s', (role) => {
    expect(isAdminRole(role)).toBe(false);
  });
});
