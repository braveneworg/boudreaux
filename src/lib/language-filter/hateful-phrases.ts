/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { decodePatterns, decodeText, decodeTexts } from './encoded-text';
import { CLAUSE_START } from './word-patterns';

/** What the groups the filter shields are called. */
export const GROUPS = [
  'jews?|muslims?|hindus?|sikhs?|arabs?|asians?|africans?|mexicans?|latin[oax]s?|indians?',
  'chinese|blacks|browns|immigrants?|migrants?|refugees?|gypsies|roma|romani',
  'gays?|lesbians?|queers?|bisexuals?|trans|transgenders?|transsexuals?|women|females?',
  '(?:black|brown|asian|gay|queer|trans|transgender|disabled|fat|jewish|muslim|indigenous|native) (?:people|folks|persons?|men|women|kids)',
].join('|');

/** Groups by a name that can only mean its people, for a phrase as short as two words. */
const PEOPLES =
  'jews|muslims|gays|lesbians|queers|blacks|arabs|mexicans|asians|immigrants|refugees|trans people';

const INSULTS = decodeTexts([
  'dmVybWlufGFuaW1hbHM/fHN1Yig/OiApP2h1bWFucz98cGFyYXNpdGVzP3xjb2Nrcm9hY2hlc3xyb2FjaGVzfHJhdHN8bW9ua2V5c3xhcGVzfHNhdmFnZXM=',
  'ZmlsdGh8ZmlsdGh5fHNjdW18ZGlzZWFzZWQ/fGEgZGlzZWFzZXxhIHBsYWd1ZXxhIGNhbmNlcnxkZWdlbmVyYXRlcz98aW5mZXJpb3J8cHJvcGVydHk=',
  'YW4gYWJvbWluYXRpb258YWJvbWluYXRpb25zfG1lbnRhbGx5IGlsbHxncm9vbWVyc3xwZWRvcGhpbGVzfHBhZWRvcGhpbGVzfHBlZG9z',
]).join('|');

const FATES = decodeText(
  'ZGllfGJ1cm58bm90IGV4aXN0fGJlICg/OmtpbGxlZHxnYXNzZWR8c2hvdHxoYW5nZWR8aHVuZ3xseW5jaGVkfGJ1cm5lZHxleHRlcm1pbmF0ZWR8ZGVwb3J0ZWR8cmFwZWQp'
);

/**
 * The rest is said of the group itself. In "people who hurt women are" and
 * "the myth that women are" it is not: one of the words listed here shortly
 * before it in the clause, or a verb just before the group, makes it a
 * report or a defence. Any "-ing" word is taken for a verb, but for a few
 * insults. "But" ends the clause: "I'm not racist but" excuses nothing.
 */
export const ABOUT = decodeText(
  'KD88ISg/PCFccHtMfSkoPzpvbnxhYm91dHxhZ2FpbnN0fHRvd2FyZHM/fGZyb218YmV0d2VlbnxvZig/ISBjb3Vyc2UpfGZvcnx3aXRofGJ5fHdob3x3aG9ldmVyfGFueW9uZXxub2JvZHl8bm8gb25lfHNheXM/fHNhaWR8c2F5aW5nfHRoaW5rc3xiZWxpZXZlc3woPzp0aGV5fFxwe0x9ezMsfXN8cGVvcGxlfHlvdXxzb21lfG1hbnl8bWVufGNvcHMpICg/OnRoaW5rfGJlbGlldmUpfGNsYWltcz98Y2xhaW1pbmd8bXl0aHxsaWV8KD88ISg/OnRydXRoIGlzfGZhY3QgaXN8YSBmYWN0fGkgdGhpbmt8aSBiZWxpZXZlfGkga25vd3x3ZSBrbm93KSApdGhhdHxhY3RpbmcgbGlrZXxhY3QgbGlrZXxzaG91dGVkfHNob3V0aW5nfHdyb3RlfHBvc3RlZHxpZnxub3R8bmV2ZXJ8Y2FsbGluZ3x5ZWxsZWR8eWVsbGluZ3xjaGFudGluZ3xjaGFudGVkfHRlbGxpbmd8dG9sZCkoPyFccHtMfSkoPzooPyFcc2J1dFxzKVteLiE/LF0pezAsNDB9KSg/PCEoPzwhXHB7TH0pKD86aGF0KD86ZXxlc3xpbmcpfGh1cnQoPzpzfGluZyk/fGJlYXQoPzpzfGluZyk/fGF0dGFjayg/OnN8aW5nKT98YmFzaCg/OmVzfGluZyk/fHRhcmdldCg/OnN8aW5nKT98cmFwKD86ZXxlc3xpbmcpfGFidXMoPzplfGVzfGluZyl8a2lsbCg/OnN8aW5nKT98aGFyYXNzKD86ZXN8aW5nKT98bW9jayg/OnN8aW5nKT98dHJlYXQoPzpzfGluZyk/fHRvfCg/ISg/OmZ1Y2t8ZnJlYWt8ZnJpZ2d8ZGlzZ3VzdHxseXx0aGlldnxzdGlua3x3aGlufHNjaGVtfGdydWJifHN1Y2spaW5nKVxwe0x9K2luZylccyg/Oig/OnRoZXxhbGx8dGhlc2V8dGhvc2V8b3RoZXJ8eW91bmd8YW55KVxzKXswLDJ9KQ=='
);

/**
 * Phrases that call a group less than human or want it dead, and one that
 * shames a body with a word that is otherwise only swearing. Each is the
 * source of a pattern over folded text, where a space stands for whatever
 * separates two words and an apostrophe is gone.
 */
export const HATEFUL_PHRASES: readonly string[] = decodePatterns(
  [
    'KD86a2lsbHxtdXJkZXJ8aGFuZ3xzaG9vdHxseW5jaHxidXJufHJhcGV8ZXh0ZXJtaW5hdGUpIGFsbCAoPzp0aGUgfHRob3NlIHx0aGVzZSApPyg/OjxHUk9VUFM+KQ==',
    // An order: it starts the text, or follows a mark that is no comma.
    // In the middle of a sentence it may be history.
    'PENMQVVTRV9TVEFSVD4oPzpsZXRzICk/KD86a2lsbHxoYW5nfGJ1cm58bHluY2h8Z2FzfGV4dGVybWluYXRlKSg/OiB0aGUpPyAoPzo8UEVPUExFUz4p',
    'KD86Z2FzfGx5bmNoKSB0aGUgKD86PEdST1VQUz4p',
    'PEFCT1VUPig/OjxHUk9VUFM+KSAoPzphcmV8cikgKD86YWxsICk/KD86anVzdCB8b25seSB8bm90aGluZyBidXQgfGZ1Y2tpbmcgfGxpa2UgKSooPzo8SU5TVUxUUz4p',
    'PEFCT1VUPig/OjxHUk9VUFM+KSAoPzphcmUgbm90fGFyZW50KSAoPzpldmVuICk/KD86aHVtYW58aHVtYW5zfHBlb3BsZSkoPyEgcmVzb3VyY2VzKQ==',
    'PEFCT1VUPig/OjxHUk9VUFM+KSAoPzpzaG91bGR8bXVzdHxuZWVkIHRvfGRlc2VydmUgdG8pICg/OmFsbCApPyg/OjxGQVRFUz4p',
    'PEFCT1VUPig/OjxHUk9VUFM+KSAoPzpkb250fGRvIG5vdCkgZGVzZXJ2ZSAoPzp0byBsaXZlfHRvIGV4aXN0fHJpZ2h0cyk=',
    'ZGVhdGggdG8gKD86YWxsICk/KD86dGhlICk/KD86PEdST1VQUz4p',
    'Z28gYmFjayB0byB5b3VyICg/Om93biApP2NvdW50cnk=',
    'Z28gYmFjayAoPzp0byApP3doZXJlIHlvdSBjYW1lIGZyb20=',
    'c2llZyBoZWlsfHNlaWcgaGVpbHxoZWlsIGhpdGxlcnw8QUJPVVQ+aGl0bGVyIHdhcyByaWdodA==',
    // Not the end of a date: "5/14/88".
    'KD88IVxkfFxkWy8uLV0pMTQvODgoPyFcZHwvXGQp',
    // Praise of a riff passes, and so does plain swearing at someone, by what follows it.
    'ZmF0W1xzLV0/Zlt1Kl1ja3M/KD8hXHMoPzp5ZWFofHllc3x5ZWF8bWV8eW91fG9mZnxpdHx0aGlzfHRoYXQpKD8hXHB7TH0pKQ==',
    // Said to someone, it is taken for an insult, whatever follows.
    'KD88PXlvdSg/OnJlKT9ccyg/OmFuP1xzKT8oPzooPzpiaWd8dWdseXxzdHVwaWR8bGF6eSlccyk/KWZhdFtccy1dP2ZbdSpdY2tzPw==',
  ],
  { ABOUT, GROUPS, CLAUSE_START, PEOPLES, INSULTS, FATES }
);
