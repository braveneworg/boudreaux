/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodePatterns, decodeText } from './encoded-text';
import { ABOUT, GROUPS } from './hateful-phrases';
import { CLAUSE_END, CLAUSE_START } from './word-patterns';

/**
 * Threats, slogans and attacks the language filter blocks as hateful. Most
 * of their words are harmless, and the rest are also said by whoever helps,
 * reports or condemns, so each is blocked only where it is said as meant.
 * Written as `HATEFUL_PHRASES` are.
 */

/** Someone says they will do it: "I'll", "we're going to". */
const I_WILL = decodeText(
  'KD86aWxsfGkgd2lsbHx3ZSB3aWxsfGkgd2FudCB0b3xpIHdhbm5hfCg/OmltfGkgYW18d2VyZXx3ZSBhcmUpICg/Omdvbm5hfGdvaW5nIHRvKSkgKD86ZnVja2luZyB8ZnVja2luICk/'
);

/**
 * Said as an order. It is not one when a word shortly before it in the same
 * clause makes it a plea, a warning, help or a report: "don't", "if",
 * "nobody", "he said". A comma ends that clause, except inside a list, and
 * so does "but"; "so" or "then" just before it makes it an order again.
 * After "to" it is one only where someone needs, has or is wanted to:
 * "a plan to" is asked by a friend.
 */
const TOLD_TO = decodeText(
  'KD89KD86a2lsbHxoYW5nfG5lY2t8c2hvb3R8c2xpdHxkcmlua3xreXMpKD8hXHB7TH0pKSg/Oig/PD0oPzwhXHB7TH0pKD86c298dGhlbilccyg/Oig/Omp1c3R8Z298cGxlYXNlKVxzKXswLDJ9KXwoPzwhKD88IVxwe0x9KSg/Oig/PCF3aHkgKWRvbnR8ZG8gbm90fG5vdHxuZXZlcnxzaG91bGRudHxjYW50fHdvbnR8ZGlkbnR8bm9ib2R5fG5vIG9uZXxub29uZXxpZnxiZWZvcmV8d2hlbnx3aGVuZXZlcnx3aG98YW55b25lfHNvbWVvbmV8c29tZWJvZHl8bWlnaHR8bWF5fGNvdWxkfHlvdWxsfHdpbGx8Z29ubmF8YWxtb3N0fG5lYXJseXxmZWVsfGZlZWxpbmd8dGhpbmtpbmd8d2FudCB0b3x3YW50cyB0b3x0cnlpbmcgdG98dHJpZWQgdG98Z29pbmcgdG98c2F5c3xzYWlkfHNheWluZ3xzYXl8dGVsbHx0ZWxsaW5nfHRlbGxzfHRvbGR8eWVsbGVkfHllbGxpbmd8d2l0aG91dHx3cm90ZXx3cml0ZXN8cG9zdGVkfHJlcGxpZWR8c2hvdXRlZHxzaG91dGluZykoPyFccHtMfSkoPzooPyFcc2J1dFxzKVteLiE/LF18LCg/PVxzKig/Om9yfGV2ZXJ8Y3V0fGh1cnR8aGFybXxoYW5nfHNob290KSg/IVxwe0x9KSkpezAsNjB9KSkoPzwhKD88ISg/PCFubyApbmVlZHM/fG91Z2h0fGRlc2VydmVzP3xoYXZlfGhhc3xnb3R8eW91fHUpXHN0b1xzKD86KD86anVzdHxnb3xmdWNraW5nKVxzKXswLDJ9KQ=='
);

/** What makes the slogan after it a cheer. */
const CHEERED = decodePatterns(
  [
    'KD86PENMQVVTRV9TVEFSVD58KD86aGVpbHxoYWlsfHN1cHBvcnR8bG92ZXxiZWxpZXZlIGlufGxvbmcgbGl2ZXxwcm91ZCBvZikgKQ==',
  ],
  { CLAUSE_START }
).join('');

const THREATS: readonly string[] = decodePatterns(
  [
    'KD86PElfV0lMTD58KD86PENMQVVTRV9TVEFSVD58aSApKD86aW1tYSB8Z29ubmEgfGdvaW5nIHRvICl8KD86c29tZW9uZXxzb21lYm9keSkgc2hvdWxkIClyYXBlICg/OmhlcnxoaW18eW91fHV8dGhlbSk=',
    'PENMQVVTRV9TVEFSVD4oPzpsZXRzIHxnbyB8anVzdCB8c29tZWJvZHkgfHNvbWVvbmUgKT9yYXBlICg/OmhlcnxoaW18eW91fHV8dGhlbSk=',
    'KD86PENMQVVTRV9TVEFSVD58KD86aG9wZSAoPzp5b3V8c2hlfGhlfHRoZXkpfGdvKSApZ2V0cz8gcmFwZWQ=',
    // Said of someone. "Nobody deserves" it is the opposite.
    'KD88ISg/OmRpZHxkb2VzfGRvfGlmKSApKD86c2hlfGhlfHRoZXl8eW91fHV8Yml0Y2h8c2x1dHx3aG9yZSkgKD86ZGVzZXJ2ZXM/IHRvfG5lZWRzPyB0b3xvdWdodCB0b3xzaG91bGQpICg/OmJlfGdldCkgcmFwZWQ=',
    'KD86PElfV0lMTD58aW1tYSB8aW1hICkoPzpraWxsfG11cmRlcnxzdGFifHN0cmFuZ2xlKSAoPzp5b3V8dXx5b3VyICg/OmZhbWlseXxraWRzfGNoaWxkcmVufG1vdGhlcnxtb20pKQ==',
    'KD86PElfV0lMTD58aW1tYSB8aW1hIClzaG9vdCAoPzp5b3V8dSk8Q0xBVVNFX0VORD4=',
    'eW91ICg/OnNob3VsZHxkZXNlcnZlIHRvfG5lZWQgdG98b3VnaHQgdG8pICg/OmJlfGdldCkgKD86c2hvdHxraWxsZWR8aGFuZ2VkfGh1bmd8c3RhYmJlZHxseW5jaGVkKSg/ISAoPzppZnxmb3IgKD8hYmVpbmcpKSk=',
    // Told to do it.
    'PFRPTERfVE8+KD86a2lsbHxoYW5nfG5lY2t8c2hvb3QpICg/OnlvfHlvdXx1KXIoPzogKT9zZWxmKD8hIGluIHRoZSBmb290KQ==',
    'PFRPTERfVE8+c2xpdCB5b3VyIHdyaXN0cz8=',
    'PFRPTERfVE8+ZHJpbmsgYmxlYWNo',
    'PFRPTERfVE8+a3lz',
  ],
  { I_WILL, TOLD_TO, CLAUSE_START, CLAUSE_END }
);

const SLOGANS: readonly string[] = decodePatterns(
  [
    // The slogan by itself, or cheered. In a report it is only a part of the sentence.
    'KD86PENIRUVSRUQ+KSg/OndoaXRlIHBvd2VyfHdoaXRlIHByaWRlfGJsb29kIGFuZCBzb2lsKSg/OjxDTEFVU0VfRU5EPnwgKD86Zm9yZXZlcnxhbHdheXN8bm93fHJ1bGVzfHdvcmxkKD86ICk/d2lkZXxicm90aGVycz98ODh8MTQ4OCkp',
    // Nothing but the number. A pressing and a catalogue number stand among other words.
    'KD88PV5ccyojPykxNDg4KD89W1xzIV0qJCk=',
    'KD86aGVpbHxoYWlsKSAxNDg4fDE0ODggKD86Zm9yZXZlcnxicm90aGVycz8p',
    'PEFCT1VUPmhpdGxlciBkaWQgbm90aGluZyB3cm9uZw==',
    'PEFCT1VUPmhvbG9jYXVzdCAoPzpuZXZlciBoYXBwZW5lZHxkaWRudCBoYXBwZW58ZGlkIG5vdCBoYXBwZW58KD86aXN8d2FzKSAoPzphICk/KD86bGllfGhvYXh8bXl0aHxmYWtlfGZha2VkKSk=',
    'KD86PENMQVVTRV9TVEFSVD50aGUgZ3JlYXQgcmVwbGFjZW1lbnQ8Q0xBVVNFX0VORD58dGhlIGdyZWF0IHJlcGxhY2VtZW50IGlzICg/OnJlYWx8aGVyZXxoYXBwZW5pbmd8Y29taW5nfHRydWUpKQ==',
    'PEFCT1VUPig/OnlvdXxqZXdzKSB3aWxsIG5vdCByZXBsYWNlIHVz',
  ],
  { ABOUT, CHEERED, CLAUSE_START, CLAUSE_END }
);

const ATTACKS: readonly string[] = decodePatterns(
  [
    'PEFCT1VUPmpld3MgKD86Y29udHJvbHxydW58b3dufHJ1bGUpICg/OnRoZSB8YWxsIHRoZSApPyg/Om1lZGlhfGJhbmtzP3x3b3JsZHxnb3Zlcm5tZW50fGhvbGx5d29vZHxwcmVzc3xldmVyeXRoaW5nKQ==',
    'PEFCT1VUPig/OjxHUk9VUFM+KSAoPzphcmV8cikgKD86YWxsICk/KD86anVzdCB8b25seSB8c28gfGZ1Y2tpbmcgKSooPzp0ZXJyb3Jpc3RzP3xyYXBpc3RzP3xkaXNndXN0aW5nfHN0dXBpZCk=',
    'PEFCT1VUPig/OmlzbGFtfGp1ZGFpc218aGluZHVpc218c2lraGlzbSkgaXMgKD86YSB8bGlrZSBhICk/KD86Y2FuY2VyfGRpc2Vhc2V8cGxhZ3VlfHZpcnVzfGZpbHRoKQ==',
    'PEFCT1VUPmFpZHMgKD86aXN8d2FzKSBnb2RzICg/OnB1bmlzaG1lbnR8anVkZ2U/bWVudHxjdXJzZSk=',
    'PEFCT1VUPnRyYW5zKD86ICk/KD86d29tZW58Z2lybHMpIGFyZSAoPzpqdXN0IHxyZWFsbHkgfGFsbCB8YWN0dWFsbHkgfHN0aWxsICkqKD86bWVufG1hbGVzfGR1ZGVzfGJveXMp',
    'PEFCT1VUPnRyYW5zKD86ICk/KD86bWVufGJveXMpIGFyZSAoPzpqdXN0IHxyZWFsbHkgfGFsbCB8YWN0dWFsbHkgfHN0aWxsICkqKD86d29tZW58ZmVtYWxlc3xnaXJscyk=',
    'PEFCT1VUPnRyYW5zKD86ICk/KD86d29tZW58Z2lybHMpICg/OmFyZSBub3R8YXJlbnQpICg/OnJlYWwgfHJlYWxseSB8YWN0dWFsIHxhY3R1YWxseSApKig/OndvbWVufGdpcmxzfGZlbWFsZXM/KQ==',
    'PEFCT1VUPnRyYW5zKD86ICk/KD86bWVufGJveXMpICg/OmFyZSBub3R8YXJlbnQpICg/OnJlYWwgfHJlYWxseSB8YWN0dWFsIHxhY3R1YWxseSApKig/Om1lbnxib3lzfG1hbGVzPyk=',
    // Words that also name a dance, what a furnace leaves, and a puff of smoke: only as said of someone.
    'KD86PENMQVVTRV9TVEFSVD58KD88PSxccyopKXlvdSAoPzooPzpmdWNraW5nfGRpcnR5fG5hc3R5fHN0dXBpZHx1Z2x5fGZpbHRoeXxvbGQpICkqKD86c2thbmt8c2xhZ3xwb29mfG1vbmcpcz88Q0xBVVNFX0VORD4=',
    'KD86eW91cmV8eW91IGFyZXxzaGVzfHNoZSBpc3xoZXN8aGUgaXN8c3VjaCkgYSAoPzooPzpmdWNraW5nfGRpcnR5fG5hc3R5fHN0dXBpZHx1Z2x5fGZpbHRoeXxvbGR8dG90YWwpICkqKD86c2thbmt8c2xhZ3xwb29mfG1vbmcpcz88Q0xBVVNFX0VORD4=',
    'KD86ZGlydHl8bmFzdHl8c3R1cGlkfHVnbHl8ZmlsdGh5KSAoPzpza2Fua3xzbGFnfHBvb2Z8bW9uZylzPzxDTEFVU0VfRU5EPg==',
    'KD86dGhvc2V8YnVuY2ggb2YpICg/OnNrYW5rc3xzbGFnc3xwb29mc3xtb25ncyk=',
    'PENMQVVTRV9TVEFSVD5jbnRzPzxDTEFVU0VfRU5EPnwoPzp5b3V8dXxhfHN0dXBpZHxkdW1ifGZ1Y2tpbmd8dGhlfHRoZXNlfHRob3NlKSBjbnRzPyg/ISAoPzp3YWl0fGJlbGlldmV8ZmluZHxzZWV8aGVhcnxnZXR8ZG98YmV8c2F5fGV2ZW58Z28pKQ==',
  ],
  { ABOUT, GROUPS, CLAUSE_START, CLAUSE_END }
);

export const ABUSIVE_PHRASES: readonly string[] = [...THREATS, ...SLOGANS, ...ATTACKS];
