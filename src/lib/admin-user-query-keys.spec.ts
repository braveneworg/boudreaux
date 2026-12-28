/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { queryKeys } from './query-keys';

describe('queryKeys.adminUsers', () => {
  it('keys the users by their search, case and outer spaces ignored', () => {
    expect(queryKeys.adminUsers.list('  Fan ')).toEqual(['adminUsers', 'list', 'fan']);
  });

  it('keys the unsearched list under an empty search, below the root', () => {
    expect(queryKeys.adminUsers.list()).toEqual([...queryKeys.adminUsers.all, 'list', '']);
  });
});
