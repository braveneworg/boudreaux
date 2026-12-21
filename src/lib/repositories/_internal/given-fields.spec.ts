/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { givenFields } from './given-fields';

describe('givenFields', () => {
  it('leaves out only the fields left undefined', () => {
    expect(givenFields({ a: undefined, b: null, c: '', d: 0, e: false, f: 'x' })).toEqual({
      b: null,
      c: '',
      d: 0,
      e: false,
      f: 'x',
    });
  });
});
