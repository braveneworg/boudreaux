/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodePatterns, decodeTexts } from './encoded-text';
import { CLAUSE_END, CLAUSE_START } from './word-patterns';

/**
 * The sexual words the language filter blocks: sex organs, by their names
 * or their slang, and explicit sex. The word "sex" is not one. Each word
 * covers what one of `HATEFUL_WORDS` does.
 */
export const SEXUAL_WORDS: readonly string[] = decodeTexts([
  // Organs
  ...[
    'cGVuaXM=',
    'cGVuaXNlcw==',
    'cGVuaWxl',
    'ZGljaw==',
    'ZGlja2hlYWQ=',
    'ZGlja2ZhY2U=',
    'ZGlja3dhZA==',
    'Y29jaw==',
    'cHJpY2s=',
  ],
  ...[
    'c2NobG9uZw==',
    'cGVja2Vy',
    'cGhhbGx1cw==',
    'Zm9yZXNraW4=',
    'Ym9uZXI=',
    'aGFyZG9u',
    'ZXJlY3Rpb24=',
  ],
  ...[
    'dGVzdGljbGU=',
    'dGVzdGVz',
    'c2Nyb3R1bQ==',
    'YmFsbHNhY2s=',
    'YmFsbCBzYWNr',
    'bnV0c2Fjaw==',
    'bnV0IHNhY2s=',
  ],
  ...[
    'dmFnaW5h',
    'dmFnaW5hbA==',
    'dnVsdmE=',
    'bGFiaWE=',
    'Y2xpdA==',
    'Y2xpdG9yaXM=',
    'cHVzc3k=',
    'cHVzc2llcw==',
    'dHdhdA==',
  ],
  ...[
    'Y29vY2g=',
    'Y29vY2hpZQ==',
    'cHVuYW5p',
    'bWluZ2U=',
    'Y2FtZWx0b2U=',
    'Y2FtZWwgdG9l',
    'Z2VuaXRhbA==',
    'Z2VuaXRhbGlh',
  ],
  ...['Ym9vYg==', 'Ym9vYmllcw==', 'dGl0cw==', 'dGl0dHk=', 'dGl0dGllcw==', 'YW51cw==', 'YW5hbA=='],
  // Acts, and what comes of them
  ...[
    'Y29ja3N1Y2tlcg==',
    'Y29ja3N1Y2tpbmc=',
    'ZGlja3N1Y2tlcg==',
    'YmlnZGljaw==',
    'Ymxvd2pvYg==',
    'YmxvdyBqb2I=',
    'aGFuZGpvYg==',
    'aGFuZCBqb2I=',
    'Zm9vdGpvYg==',
  ],
  ...[
    'cmltam9i',
    'cmltIGpvYg==',
    'ZGVlcHRocm9hdA==',
    'ZGVlcHRocm9hdGluZw==',
    'ZmVsbGF0aW8=',
    'Y3VubmlsaW5ndXM=',
  ],
  ...[
    'Y3Vt',
    'Y3VtbWluZw==',
    'Y3Vtc2hvdA==',
    'Y3Vtc2x1dA==',
    'aml6eg==',
    'amlzbQ==',
    'c2VtZW4=',
    'c3Blcm0=',
    'Y3JlYW1waWU=',
  ],
  ...[
    'ZWphY3VsYXRl',
    'ZWphY3VsYXRlZA==',
    'ZWphY3VsYXRpbmc=',
    'ZWphY3VsYXRpb24=',
    'b3JnYXNt',
    'b3JnYXNtaWM=',
  ],
  ...[
    'bWFzdHVyYmF0ZQ==',
    'bWFzdHVyYmF0ZWQ=',
    'bWFzdHVyYmF0aW5n',
    'bWFzdHVyYmF0aW9u',
    'd2Fuaw==',
    'd2Fua2luZw==',
  ],
  ...[
    'amVyayBvZmY=',
    'amVya2luZyBvZmY=',
    'amVya2VkIG9mZg==',
    'amFjayBvZmY=',
    'amFja2luZyBvZmY=',
    'amFja2VkIG9mZg==',
    'ZmluZ2VyYmFuZw==',
    'ZmluZ2VyIGJhbmc=',
  ],
  ...[
    'ZmlzdGluZw==',
    'Z2FuZ2Jhbmc=',
    'Z2FuZyBiYW5n',
    'Z2FuZ2JhbmdlZA==',
    'YnV0dCBzZXg=',
    'YW5hbCBzZXg=',
    'b3JhbCBzZXg=',
    'dGhyZWVzb21l',
    'b3JneQ==',
    'b3JnaWVz',
  ],
  ...[
    'c29kb215',
    'c29kb21pemU=',
    'c29kb21pemVk',
    'dGl0ZnVjaw==',
    'bXVmZiBkaXZlcg==',
    'ZG9nZ3kgc3R5bGU=',
    'YnVra2FrZQ==',
  ],
  ...[
    'aGF2ZSBzZXggd2l0aA==',
    'aGFzIHNleCB3aXRo',
    'aGFkIHNleCB3aXRo',
    'aGF2aW5nIHNleCB3aXRo',
    'c2V4dWFsIGludGVyY291cnNl',
  ],
  // Things, pictures and moods
  ...[
    'ZGlsZG8=',
    'dmlicmF0b3I=',
    'YnV0dCBwbHVn',
    'c3RyYXBvbg==',
    'cG9ybg==',
    'cG9ybm8=',
    'cG9ybnN0YXI=',
    'cG9ybmh1Yg==',
  ],
  ...['cG9ybm9ncmFwaHk=', 'bmFrZWQgcGljcw==', 'bnVkZSBwaWNz', 'cG9vbnRhbmc=', 'ZGVlcCB0aHJvYXQ='],
  ...['YnV0dGhvbGU=', 'cHVzeQ==', 'cHZzc3k='],
  ...[
    'aGVudGFp',
    'bWlsZg==',
    'Z2lsZg==',
    'c2V4dGluZw==',
    'c2VuZCBudWRlcw==',
    'ZGlja3BpYw==',
    'aG9ybnk=',
  ],
]);

/** Phrases that are explicit though the filter lets the words in them pass elsewhere. Written as `HATEFUL_PHRASES` are. */
export const SEXUAL_PHRASES: readonly string[] = decodePatterns(
  [
    // Only where it ends, or goes on to when or how: "her new album" after it is swearing.
    'bGV0cyBmdWNrKD86PENMQVVTRV9FTkQ+fCAoPzp0b25pZ2h0fG5vd3xhbGwgbmlnaHQpKQ==',
    'ZnVjayBoZXIoPzooPz1ccyooPzpbXlxwe0x9XHB7Tn1ccyxdfCQpKXwgKD86aGFyZHx0b25pZ2h0fGFsbCBuaWdodHxicmFpbnN8ZnJvbSBiZWhpbmR8c28gaGFyZHxpbiB0aGUpKQ==',
    'ZnVjayBtZSAoPzpoYXJkfGhhcmRlcnx0b25pZ2h0fGRhZGR5fGJhYnkp',
    'ZWF0ICg/Om1lfGhlcnx5b3UpIG91dCg/ISBvZik=',
    'KD86PENMQVVTRV9TVEFSVD58KD86aXxzaGV8c2hlc3xoZXxoZXN8dGhleXx5b3V8aW18bGV0c3x0b3x3YW5uYXxnb25uYXxsZXQgbWUpICkoPzpnb3xnb2VzfGdvaW5nfHdlbnQpIGRvd24gb24gKD86bWV8aGVyfGhpbXx5b3Up',
    'dGl0',
    'cHIwbg==',
    // With "up" or "over" after it, it is swearing.
    'KD86d2FudCB0b3x3YW5uYXxsZXQgbWUpIGZ1Y2sgKD86eW91fGhlcnxoaW18bWUpKD8hICg/Oig/OmFsbCApP3VwfG92ZXIpKD8hXHB7TH0pKQ==',
    // Off the couch or the stage, it is praise of a record.
    'c3VjayAoPzptZXx5b3V8aGltfGhlcikgb2ZmKD8hICg/OnRoZXx5b3VyKSAoPzpjb3VjaHxzb2ZhfGNoYWlyfHNlYXR8c3RhZ2V8Zmxvb3J8c3RyZWV0fHBsYW5ldCkp',
    // Also British for a mistake, and so harmless by itself: see `HARMLESS_WORDS`.
    'Y29ja1xzdXBccyg/OnlvdXJ8bXl8aGVyfGhpc3x0aGVpcilccyg/Olxwe0x9K1xzKT8oPzphc3N8YXNzaG9sZXxhcnNlfGFyc2Vob2xlfGJ1bXxidXR0fGhvbGV8bW91dGh8dGhyb2F0KQ==',
    'KD86bXl8aGlzKVxzY29ja1xzdXBccyg/OnlvdXxoZXJ8aGltfGluc2lkZSl8Y29ja1xzdXBcc2FuZFxzZG93bg==',
  ],
  { CLAUSE_START, CLAUSE_END }
);

/** Sexual words blocked wherever they stand in a username, inside a longer word too. */
export const SEXUAL_INSIDE_USERNAME: readonly string[] = decodeTexts([
  ...[
    'cGVuaXM=',
    'dmFnaW5h',
    'cHVzc3k=',
    'ZGlja2hlYWQ=',
    'bXlkaWNr',
    'YmlnZGljaw==',
    'aHVnZWRpY2s=',
    'ZGlja3BpYw==',
  ],
  ...[
    'Y29ja3N1Y2s=',
    'bXljb2Nr',
    'YmlnY29jaw==',
    'aHVnZWNvY2s=',
    'Ymxvd2pvYg==',
    'aGFuZGpvYg==',
    'cmltam9i',
    'Y3Vtc2hvdA==',
  ],
  ...[
    'ZGVlcHRocm9hdA==',
    'Z2FuZ2Jhbmc=',
    'dGl0dGllcw==',
    'YmlndGl0cw==',
    'aml6eg==',
    'cG9ybg==',
    'aGVudGFp',
    'ZGlsZG8=',
  ],
  ...[
    'c3Vja2NvY2s=',
    'bGV0c2Z1Y2s=',
    'c3Vja2RpY2s=',
    'dGhpY2tkaWNr',
    'ZmF0ZGljaw==',
    'Y3VtZHVtcA==',
    'Y2xpdGNvbW1hbmRlcg==',
    'YW5hbHNleA==',
  ],
  ...['b3JnYXNt', 'bWFzdHVyYmF0', 'dGVzdGljbGU=', 'c2Nyb3R1bQ==', 'c2NobG9uZw==', 'Y2xpdG9yaXM='],
]);
