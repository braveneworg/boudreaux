/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { groupBy } from './group-by';

describe('groupBy', () => {
  it('groups items by the key each gives, keeping their order within a group', () => {
    const rows = [
      { id: 'a', artistId: 'x' },
      { id: 'b', artistId: 'y' },
      { id: 'c', artistId: 'x' },
    ];

    expect([...groupBy(rows, ({ artistId }) => artistId)]).toEqual([
      ['x', [rows[0], rows[2]]],
      ['y', [rows[1]]],
    ]);
  });

  it('leaves out an item whose key is null', () => {
    expect([...groupBy([{ artistId: null }], ({ artistId }) => artistId)]).toEqual([]);
  });

  it('answers an empty map for no items', () => {
    expect(groupBy([], () => 'key').size).toBe(0);
  });
});
