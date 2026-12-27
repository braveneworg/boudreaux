/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  boardPickName,
  boardPickParams,
  isSameBoardPick,
  readBoardPick,
  toBoardPick,
} from './board-pick';

const read = (query: string): ReturnType<typeof readBoardPick> =>
  readBoardPick(new URLSearchParams(query));

const TAG = { kind: 'tag', value: 'flexi' } as const;
const CATEGORY = { kind: 'category', value: 'VINYL' } as const;

describe('readBoardPick', () => {
  it('reads no pick from an address that names none', () => {
    expect(read('topic=x')).toBeNull();
  });

  it('reads a tag, tidied as a stored one is', () => {
    expect(read('tag=%23Seven%20Inch')).toEqual({ kind: 'tag', value: 'seven-inch' });
  });

  it('reads a tag with no text as no pick', () => {
    expect(read('tag=%23')).toBeNull();
  });

  it('reads a category, whatever the case', () => {
    expect([read('category=vinyl'), read('category=VINYL')]).toEqual([CATEGORY, CATEGORY]);
  });

  // A shared link, or a page reloaded after the category was retired.
  it('reads a category the board no longer has as General', () => {
    expect(read('category=records')).toEqual({ kind: 'category', value: 'GENERAL' });
  });

  it('reads a category the board never had as no pick', () => {
    expect(read('category=polka')).toBeNull();
  });

  it('reads one pick, the tag, when the address names both', () => {
    expect(read('category=vinyl&tag=flexi')).toEqual(TAG);
  });
});

describe('toBoardPick', () => {
  it.each([TAG, CATEGORY])('answers a $kind the board has as it is', (pick) => {
    expect(toBoardPick(pick)).toEqual(pick);
  });

  it.each(['POTTERY', 'RECORDS'])('answers none for %s, which the board does not have', (value) => {
    expect(toBoardPick({ kind: 'category', value })).toBeNull();
  });
});

describe('boardPickParams', () => {
  it.each([
    [TAG, { tag: 'flexi' }],
    [CATEGORY, { category: 'vinyl' }],
  ])('writes %o as the query that is read back as it', (pick, params) => {
    expect(boardPickParams(pick)).toEqual(params);
    expect(readBoardPick(new URLSearchParams(boardPickParams(pick)))).toEqual(pick);
  });

  it('writes nothing for no pick', () => {
    expect(boardPickParams(null)).toEqual({});
  });
});

describe('boardPickName', () => {
  it('names a tag with its sign and a category by its label', () => {
    expect([boardPickName(TAG), boardPickName(CATEGORY)]).toEqual(['#flexi', 'Vinyl']);
  });
});

describe('isSameBoardPick', () => {
  it('is true of the same tag or category', () => {
    expect(isSameBoardPick(TAG, { ...TAG })).toBe(true);
  });

  it.each([
    ['another tag', { kind: 'tag', value: 'zines' } as const],
    ['a category', CATEGORY],
    ['no pick', null],
  ])('is false of a tag and %s', (_, other) => {
    expect(isSameBoardPick(TAG, other)).toBe(false);
  });
});
