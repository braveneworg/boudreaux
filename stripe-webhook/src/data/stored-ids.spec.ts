/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { readFileSync } from 'node:fs';

// The schema package reads a stored document as its row (ADR-0036), for the
// application, the database tools and this Lambda alike. A module here that
// turned `_id` into text itself would read an id its own way again, and no
// spec of its results could tell: `String` of an ObjectId is its text too.

/** `String(found._id)`, `found._id.toString()` or `found._id.toHexString()`. */
const HAND_CONVERSION = /String\([^)]*\b_id\s*\)|\b_id\??\.(?:toString|toHexString)\(/;

/** The two modules that read users and purchases, as vitest finds them from the package's root. */
const MODULES = [
  ['buyers.ts', readFileSync('src/data/buyers.ts', 'utf8')],
  ['purchases.ts', readFileSync('src/data/purchases.ts', 'utf8')],
];

describe('the stored ids this Lambda answers', () => {
  it.each(['String(found._id)', 'created._id.toString()', 'found?._id?.toHexString()'])(
    'would be flagged if converted by hand: %s',
    (source) => {
      expect(HAND_CONVERSION.test(source)).toBe(true);
    }
  );

  it.each(MODULES)('are read by the schema package in %s, not by hand', (_name, source) => {
    expect({
      byHand: HAND_CONVERSION.test(source),
      byThePackage: source.includes('toPartialRow('),
    }).toEqual({ byHand: false, byThePackage: true });
  });
});
