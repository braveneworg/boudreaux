/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import {
  allOf,
  containsText,
  equalsText,
  inTexts,
  isPresent,
  isUnset,
  isUnsetOr,
} from './filter-kit';

// The shapes the kit builds. What MongoDB matches with them is proved by
// `filter-kit.contract.spec.ts` on Docker Mongo.

describe('the filter kit', () => {
  it.each([
    ['isUnset', () => isUnset('deletedOn'), { deletedOn: null }],
    ['isUnsetOr', () => isUnsetOr('reference', true), { reference: { $in: [true, null] } }],
    ['isPresent', () => isPresent('publishedAt'), { publishedAt: { $ne: null } }],
    ['allOf', () => allOf({ a: 1 }, { b: 2 }), { $and: [{ a: 1 }, { b: 2 }] }],
    ['containsText', () => containsText('a.c'), { $regex: 'a\\.c', $options: 'i' }],
    ['equalsText', () => equalsText('(x'), { $regex: '^\\(x\\z', $options: 'i' }],
    ['inTexts', () => inTexts(['a.c', 'b']), { $regex: '^(?:a\\.c|b)\\z', $options: 'i' }],
    ['inTexts of none', () => inTexts([]), { $in: [] }],
  ])('%s builds its filter', (_name, build, expected) => {
    expect(build()).toEqual(expected);
  });
});
