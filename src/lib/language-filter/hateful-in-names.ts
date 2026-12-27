/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeTexts } from './encoded-text';

/** Hateful words blocked wherever they stand in a username, inside a longer word too. */
export const HATEFUL_INSIDE_USERNAME: readonly string[] = decodeTexts([
  ...[
    'bmlnZ2Vy',
    'bmlnZ2E=',
    'ZmFn',
    'cGhhZ2dvdA==',
    'dHJhbm55',
    'dHJhbm5pZQ==',
    'c2hlbWFsZQ==',
    'ZHlrZQ==',
    'Y29vbg==',
  ],
  ...[
    'd2V0YmFjaw==',
    'YmVhbmVy',
    'Y2hpbms=',
    'Z29vaw==',
    'a2lrZQ==',
    'cmFnaGVhZA==',
    'dG93ZWxoZWFk',
    'ZmVtaW5hemk=',
  ],
  ...[
    'Yml0Y2g=',
    'c2x1dA==',
    'd2hvcmU=',
    'Y3VudA==',
    'cmV0YXJk',
    'c2llZ2hlaWw=',
    'aGVpbGhpdGxlcg==',
  ],
  ...[
    'd2hpdGVwb3dlcg==',
    'd2hpdGVwcmlkZQ==',
    'c3BpY3M=',
    'ZGlydHlzcGlj',
    'cGFraWJhc2g=',
    'a2lsbGpld3M=',
    'a2lsbHlvdXJzZWxm',
    'Z2FzdGhlamV3cw==',
    'a2lsbGdheXM=',
  ],
  ...['a2lsbGJsYWNrcw==', 'a2lsbG11c2xpbXM=', 'a2lsbHF1ZWVycw==', 'a2lsbHRyYW5z', 'a2lsbHdvbWVu'],
]);

/**
 * The slurs a person's name or address may not be. Short on purpose:
 * some slurs are also names people have, and a real name is never refused.
 */
export const SLURS_IN_NAMES: readonly string[] = decodeTexts([
  ...[
    'bmlnZ2Vy',
    'bmlnZ2E=',
    'c2FuZCBuaWdnZXI=',
    'ZmFnZ290',
    'dHJhbm55',
    'dHJhbm5pZQ==',
    'c2hlbWFsZQ==',
    'd2V0YmFjaw==',
  ],
  ...[
    'cmFnaGVhZA==',
    'dG93ZWxoZWFk',
    'Y2hpbms=',
    'Z29vaw==',
    'c3BpYw==',
    'ZmFn',
    'a3VudA==',
    'Yml0Y2g=',
    'c2x1dA==',
    'd2hvcmU=',
    'Y3VudA==',
    'cmV0YXJk',
  ],
]);
