/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { digitalFormatFilter } from './digital-format-filter';
import * as filterKit from './filter-kit';

describe('digitalFormatFilter', () => {
  it('active is, as a Mongo filter, no withdrawal date, set to null or not at all', () => {
    expect(digitalFormatFilter.active).toEqual(filterKit.isUnset('deletedAt'));
  });
});
