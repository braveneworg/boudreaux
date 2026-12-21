/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import * as filterKit from './filter-kit';
import { purchaseFilter } from './purchase-filter';

describe('purchaseFilter', () => {
  it('active is, as a Mongo filter, no refund date, set to null or not at all', () => {
    expect(purchaseFilter.active).toEqual(filterKit.isUnset('refundedAt'));
  });
});
