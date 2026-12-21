/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { joinRows } from './join-rows';

const NAMES = new Map([['u1', 'ann']]);

describe('joinRows', () => {
  it('joins each row to the record it names, in the rows’ order', () => {
    const rows = [
      { id: 2, userId: 'u1' },
      { id: 1, userId: 'u1' },
    ];

    expect(
      joinRows(
        rows,
        NAMES,
        ({ userId }) => userId,
        ({ id }, name) => `${id}:${name}`
      )
    ).toEqual(['2:ann', '1:ann']);
  });

  it('leaves out a row whose record is not there', () => {
    expect(
      joinRows(
        ['gone', 'u1'],
        NAMES,
        (id) => id,
        (_, name) => name
      )
    ).toEqual(['ann']);
  });

  it('keeps a row whose record is an empty text', () => {
    expect(
      joinRows(
        ['u1'],
        new Map([['u1', '']]),
        (id) => id,
        (_, name) => name
      )
    ).toEqual(['']);
  });
});
