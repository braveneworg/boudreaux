/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeTexts } from './encoded-text';

/**
 * The hateful words the language filter blocks: slurs against a group, and
 * words that shame a body. A group's own name is never one, and neither is
 * "queer", which people here call themselves. Each word also covers its
 * plural in "s", its disguises, and any letter doubled further. Two words
 * written with a space also match with a hyphen or nothing between them.
 *
 * Its entries are encoded: see `encoded-text.ts`.
 */
export const HATEFUL_WORDS: readonly string[] = decodeTexts([
  // Race and ethnicity
  ...[
    'bmlnZ2Vy',
    'bmkgZ2dlcg==',
    'bmlnZ2Fy',
    'bmlnZ2E=',
    'bmlxcWE=',
    'bmlnbGV0',
    'bmln',
    'bmlnIG5vZw==',
    'c2FuZCBuaWdnZXI=',
    'd2lnZ2Vy',
  ],
  ...[
    'amlnYWJvbw==',
    'amlnZ2Fib28=',
    'cG9yY2ggbW9ua2V5',
    'anVuZ2xlIGJ1bm55',
    'cGlja2FuaW5ueQ==',
    'cGljY2FuaW5ueQ==',
  ],
  ...[
    'ZGFya2ll',
    'ZGFya3k=',
    'ZGFya2llcw==',
    'Y29vbg==',
    'c3BlYXIgY2h1Y2tlcg==',
    'a2FmZmly',
    'bmVncm9pZA==',
  ],
  ...[
    'c3BpYw==',
    'c3BpY2s=',
    'd2V0YmFjaw==',
    'YmVhbmVy',
    'Ym9yZGVyIGJ1bm55',
    'ZGFnbw==',
    'd29w',
    'cG9sYWNr',
  ],
  ...[
    'Y2hpbms=',
    'Y2hpbmt5',
    'Y2hpbmtpZXM=',
    'Y2hpbmcgY2hvbmc=',
    'Y2hpbmFtYW4=',
    'Y2hpbmFtZW4=',
    'Z29vaw==',
    'amFw',
  ],
  ...[
    'emlwcGVyaGVhZA==',
    'c2xhbnQgZXll',
    'c2xhbnQgZXllZA==',
    'Y29vbGll',
    'cGFraQ==',
    'Y3VycnkgbXVuY2hlcg==',
    'ZG90aGVhZA==',
  ],
  ...['bXVsYXR0bw==', 'Y290dG9uIHBpY2tlcg==', 'Z3lwcGVk'],
  ...[
    'aW5qdW4=',
    'cmVkc2tpbg==',
    'c3F1YXc=',
    'aGFsZiBicmVlZA==',
    'Ym9vbmc=',
    'Z3lwcG8=',
    'cGlrZXk=',
  ],
  // Religion and culture
  ...[
    'a2lrZQ==',
    'a3lrZQ==',
    'amV3ZWQ=',
    'eWlk',
    'aGVlYg==',
    'Y2hyaXN0IGtpbGxlcg==',
    'cmFnaGVhZA==',
    'dG93ZWxoZWFk',
  ],
  ...['Y2FtZWwgam9ja2V5', 'bXVkc2xpbWU=', 'bXV6emll'],
  // Gender and sexuality
  ...[
    'ZmFn',
    'ZmFnZ3k=',
    'ZmFnZ290',
    'ZmEgZ2dvdA==',
    'ZmFnZ2l0',
    'ZmFnb3Q=',
    'cGhhZ2dvdA==',
    'ZmFnZ290cnk=',
    'ZmFnYm95',
    'ZmFnIGhhZw==',
  ],
  ...[
    'ZHlrZQ==',
    'ZHlrZXk=',
    'YnVsbGR5a2U=',
    'YnVsbCBkeWtl',
    'bGVzYm8=',
    'bGV6Ym8=',
    'bGV6em8=',
    'bGV6emll',
  ],
  ...[
    'aG9tbw==',
    'c29kb21pdGU=',
    'cG9vZnRlcg==',
    'YnV0dCBwaXJhdGU=',
    'ZnVkZ2UgcGFja2Vy',
    'Y2FycGV0IG11bmNoZXI=',
  ],
  ...[
    'cnVnIG11bmNoZXI=',
    'cGlsbG93IGJpdGVy',
    'dHJhbm55',
    'dHJhbm5pZQ==',
    'dHJhbm5pZXM=',
    'c2hlbWFsZQ==',
    'bGFkeWJveQ==',
  ],
  ...['dHJvb24=', 'YmF0dHkgYm95', 'cGhhZw==', 'Zmd0'],
  // Women
  ...[
    'Yml0Y2g=',
    'Yml0Y2hlcw==',
    'Yml0Y2h5',
    'YmlhdGNo',
    'YmlvdGNo',
    'Ynl0Y2g=',
    'c29ub2ZhYml0Y2g=',
    'c2x1dA==',
    'c2x1dHR5',
  ],
  ...[
    'd2hvcmU=',
    'd2hvcmVob3VzZQ==',
    'Y3VudA==',
    'a3VudA==',
    'Y3VudHk=',
    'Y3VudGZhY2U=',
    'dGhvdA==',
    'ZmVtb2lk',
    'ZmVtaW5hemk=',
  ],
  ...['cm9hc3RpZQ==', 'YnRjaA==', 'Yml6bmF0Y2g=', 'c2x2dA=='],
  // Bodies and minds
  ...[
    'ZmF0YXNz',
    'ZmF0c28=',
    'bGFyZCBhc3M=',
    'dHViIG9mIGxhcmQ=',
    'ZmF0IHBpZw==',
    'ZmF0IGNvdw==',
    'ZmF0IHNsb2I=',
  ],
  ...[
    'ZmF0IGJhc3RhcmQ=',
    'bGFuZHdoYWxl',
    'bGFuZCB3aGFsZQ==',
    'aGFtYmVhc3Q=',
    'bWlkZ2V0',
    'cmV0YXJk',
    'cmV0YXJkZWQ=',
  ],
  ...['bW9uZ29sb2lk', 'cmV0cmQ=', 'dGFyZA==', 'ZnVja3RhcmQ=', 'bGlidGFyZA=='],
]);
