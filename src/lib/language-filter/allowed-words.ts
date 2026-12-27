/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodeTexts } from './encoded-text';

/**
 * Swearing the board lets through whatever else changes here: it is an
 * expressive punk community. It is listed so that one masked with asterisks
 * is read as one of these, and never as a blocked word of the same shape.
 */
export const SWEARING: readonly string[] = decodeTexts([
  ...[
    'ZnVjaw==',
    'ZnVja2Vk',
    'ZnVja2luZw==',
    'ZnVja2lu',
    'ZnVja2Vy',
    'bW90aGVyZnVja2Vy',
    'c2hpdA==',
    'aG9seSBzaGl0',
  ],
  ...[
    'YnVsbHNoaXQ=',
    'YXNz',
    'YXNzaG9sZQ==',
    'amFja2Fzcw==',
    'ZGFtbg==',
    'Z29kZGFtbg==',
    'Z29kZGFtbWl0',
    'Z29kZGFtbml0',
  ],
]);

/**
 * Names and sayings that hold a blocked word and are neither hateful nor
 * sexual. One of two words or more is allowed in any case; one word only as
 * it is written here.
 */
export const ALLOWED_NAMES: readonly string[] = decodeTexts([
  // Bands, records, books, films and events
  ...[
    'cHVzc3kgcmlvdA==',
    'cHVzc3kgZ2Fsb3Jl',
    'bmFzaHZpbGxlIHB1c3N5',
    'cGVyZmVjdCBwdXNzeQ==',
    'Y29jayBzcGFycmVy',
  ],
  ...[
    'Y29jayByb2Nr',
    'Y2lyY2xlIGplcmtz',
    'cmV2b2x0aW5nIGNvY2tz',
    'VmlicmF0b3Jz',
    'dGhlIGhhcmQgb25z',
    'SGFyZC1PbnM=',
    'SGFyZC1vbnM=',
    'SEFSRC1PTlM=',
    'aGFyZC1vbnM=',
    'RG9nZ3lzdHlsZQ==',
    'RGlja3M=',
    'amFjayBvZmYgamlsbA==',
  ],
  ...[
    'Y2xpdCA0NQ==',
    'Yml0Y2ggbWFnbmV0',
    'Yml0Y2ggbWFnYXppbmU=',
    'Yml0Y2hlcyBicmV3',
    'cGVuaXMgZW52eQ==',
  ],
  ...[
    'b3JnYXNtIGFkZGljdA==',
    'cG9ybm8gZm9yIHB5cm9z',
    'cnVtIHNvZG9teQ==',
    'dGhlIHJlZHNraW5z',
    'ZmF0c28gamV0c29u',
  ],
  ...[
    'ZHlrZXMgb24gYmlrZXM=',
    'ZHlrZSBtYXJjaA==',
    'ZHlrZXMgdG8gd2F0Y2ggb3V0IGZvcg==',
    'c2x1dCB3YWxr',
    'c2x1dCBzaGFtaW5n',
  ],
  ...[
    'c2x1dCBzaGFtZQ==',
    'c2x1dCBzaGFtZWQ=',
    'dmFnaW5hIG1vbm9sb2d1ZXM=',
    'cHJpY2sgdXAgeW91ciBlYXJz',
    'ZGlja3MgcGlja3M=',
    'ZHlrZSBkcmFtYQ==',
    'Ym9uZXIgcmVjb3Jkcw==',
  ],
  ...[
    'Y3VtIG9uIGZlZWwgdGhlIG5vaXpl',
    'bG92ZSBzb25ncyBmb3IgdGhlIHJldGFyZGVk',
    'aG9vY2hpZSBjb29jaGll',
  ],
  ...[
    'YnV0dGhvbGUgc3VyZmVycw==',
    'cyBvIGQga2lsbCB5b3Vyc2VsZg==',
    'cG9ybm9ncmFwaHkgYnkgdGhlIGN1cmU=',
    'Y3VyZSBwb3Jub2dyYXBoeQ==',
    'Y3VyZXMgcG9ybm9ncmFwaHk=',
    'cG9ybm9ncmFwaHkgbHA=',
    'bW9uZ29sb2lkIGJ5IGRldm8=',
    'ZGV2byBtb25nb2xvaWQ=',
    'ZGV2b3MgbW9uZ29sb2lk',
    'ZGVlcCB0aHJvYXQgc291bmR0cmFjaw==',
    'YnV0dGhvbGUgc3VyZmVy',
    'dGl0IHRhdA==',
    'Y2xldmVsYW5kIGJyb3ducw==',
    'd2FuZyBkYW5nIHN3ZWV0IHBvb250YW5n',
    'UG9ybm9ncmFwaHk=',
    'TW9uZ29sb2lk',
    'Q05U',
  ],
  // People
  ...[
    'cGhpbGlwIGsgZGljaw==',
    'ZGljayBsdWNhcw==',
    'ZGljayBoZWJkaWdl',
    'ZGljayBkYWxl',
    'ZGljayBjbGFyaw==',
    'ZGljayB0cmFjeQ==',
  ],
  ...[
    'ZGljayBjaGVuZXk=',
    'dHJpY2t5IGRpY2s=',
    'bW9ieSBkaWNr',
    'ZGljayB2YW4gZHlrZQ==',
    'dmFuIGR5a2U=',
  ],
  ...[
    'ZGljayBtYW5pdG9iYQ==',
    'ZGljayB3YWduZXI=',
    'YW5keSBkaWNr',
    'ZGljayBjYXZldHQ=',
    'ZGljayBncmF5c29u',
    'Q3VtbWluZw==',
  ],
  // Places
  ...['Y29vbiByYXBpZHM=', 'c3F1YXcgdmFsbGV5', 'VHJvb24='],
  // Sayings and things
  ...['dGl0IGZvciB0YXQ=', 'Ymx1ZSB0aXQ=', 'Z3JlYXQgdGl0', 'Y29hbCB0aXQ=', 'aGFzaCBicm93bnM='],
  ...[
    'ZG9vIHdvcA==',
    'd29wIGJvcA==',
    'd29wIGJhbQ==',
    'c3BpYyBhbmQgc3Bhbg==',
    'c3BpY2sgYW5kIHNwYW4=',
    'bWFpbmUgY29vbg==',
  ],
  ...['Y29vbiBob3VuZA==', 'Y2hpbmsgaW4gdGhlIGFybW9y', 'Y2hpbmsgaW4gdGhlIGFybW91cg=='],
  ...[
    'Y2hpbmsgaW4gaGlzIGFybW9y',
    'Y2hpbmsgaW4gaGVyIGFybW9y',
    'Y2hpbmsgaW4gdGhlaXIgYXJtb3I=',
    'aG9tbyBzYXBpZW5z',
  ],
  ...[
    'aG9tbyBlcmVjdHVz',
    'ZWNjZSBob21v',
    'Y3VtIGxhdWRl',
    'Y29jayBhbmQgYnVsbA==',
    'cGluIHByaWNr',
    'aG9ybnkgdG9hZA==',
  ],
  ...['c3Blcm0gd2hhbGU=', 'c3Blcm0gYmFuaw==', 'c3Blcm0gZG9ub3I=', 'YW5hbCByZXRlbnRpdmU='],
]);

/** Harmless words, in any case, that read as a blocked one, or have one in them as a word. */
export const HARMLESS_WORDS: readonly string[] = decodeTexts([
  'YW5uYWw=',
  'cGVubmlsZXNz',
  'cG9sbGFjaw==',
  'Y3VtbWluZ3M=',
  'Y29jayB1cA==',
]);

/** Harmless words a username may hold, though one of the words blocked inside it is in them. */
export const ALLOWED_INSIDE_USERNAME: readonly string[] = decodeTexts([
  ...[
    'c25pZ2dlcg==',
    'bmlnZ2FyZA==',
    'c2N1bnRob3JwZQ==',
    'cmFjY29vbg==',
    'dHljb29u',
    'Y29jb29u',
    'Y29vbmhvdW5k',
    'cHVjY29vbg==',
  ],
  // Fagin, Fagen, leafage, "rock of ages": no slur goes on with a vowel here.
  ...[
    'ZmFnYQ==',
    'ZmFnZQ==',
    'ZmFnaQ==',
    'ZmFndQ==',
    'dmFuZHlrZQ==',
    'a2xvbmR5a2U=',
    'cHVzc3ljYXQ=',
    'cHVzc3lmb290',
  ],
  ...[
    'cHVzc3l3aWxsb3c=',
    'cHVzc3lyaW90',
    'cGVuaXN0b25l',
    'cmV0YXJkYW50',
    'Z29iYmxlZHlnb29r',
    'd2hvcmVtZW1iZXI=',
  ],
  ...['Yml0Y2hpbg==', 'ZGlja2Vucw==', 'ZGlja2luc29u', 'Y29vbnNraW4=', 'cG9ybm9ncmFwaGVycw=='],
  // Pictures of something
  ...[
    'cm9ja3NwaWNz',
    'Z2lnc3BpY3M=',
    'YmFuZHNwaWNz',
    'Y29uY2VydHNwaWNz',
    'c2hvd3NwaWNz',
    'dG91cnNwaWNz',
  ],
  ...[
    'Y2F0c3BpY3M=',
    'ZG9nc3BpY3M=',
    'a2lkc3BpY3M=',
    'bHlyaWNzcGljcw==',
    'bXVzaWNzcGljcw==',
    'cHVua3NwaWNz',
    'dHJhbnNwaG9i',
    'YmxhY2tzYWJiYXRo',
    'c3BpY3k=',
    'c3BpY2U=',
  ],
  ...['d2hvcmVjb3Jk', 'b3Blbmlzc3Vl'],
]);
