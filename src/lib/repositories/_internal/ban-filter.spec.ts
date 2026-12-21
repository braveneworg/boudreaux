/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { banFilter } from './ban-filter';
import { isPresent, isUnset } from './filter-kit';

describe('banFilter', () => {
  it('active and lifted are the null-safe pair over unbannedAt', () => {
    expect(banFilter.active).toEqual(isUnset('unbannedAt'));
    expect(banFilter.lifted).toEqual(isPresent('unbannedAt'));
  });
});
