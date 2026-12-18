/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { banWhere } from './ban-where';
import { isPresent, isUnset } from './where-kit';

describe('banWhere', () => {
  it('active and lifted are the null-safe pair over unbannedAt', () => {
    expect(banWhere.active).toEqual(isUnset('unbannedAt'));
    expect(banWhere.lifted).toEqual(isPresent('unbannedAt'));
  });
});
