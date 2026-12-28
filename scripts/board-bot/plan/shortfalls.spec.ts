/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { shortfalls } from './shortfalls';

describe('shortfalls', () => {
  it('has nothing to say of what there is enough of, or more', () => {
    expect(
      shortfalls([
        { what: 'threads', have: 1000, wanted: 1000 },
        { what: 'votes', have: 900, wanted: 800 },
      ])
    ).toEqual([]);
  });

  it('names what there is too little of, and how much is missing', () => {
    expect(
      shortfalls([
        { what: 'threads', have: 998, wanted: 1000 },
        { what: 'replies', have: 300, wanted: 300 },
        { what: 'clips', have: 32, wanted: 33 },
      ])
    ).toEqual(['2 of 1000 threads', '1 of 33 clips']);
  });
});
