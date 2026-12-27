/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { ABUSIVE_PHRASES } from './abusive-phrases';
import { ALLOWED_INSIDE_USERNAME, ALLOWED_NAMES, HARMLESS_WORDS, SWEARING } from './allowed-words';
import { decodeText } from './encoded-text';
import { foldText } from './fold-text';
import { HATEFUL_INSIDE_USERNAME, SLURS_IN_NAMES } from './hateful-in-names';
import { HATEFUL_PHRASES } from './hateful-phrases';
import { HATEFUL_WORDS } from './hateful-words';
import { SEXUAL_INSIDE_USERNAME, SEXUAL_PHRASES, SEXUAL_WORDS } from './sexual-words';
import { wholePhrases, wholeWords, wordsInside } from './word-patterns';

import type { FoldedText } from './fold-text';

/**
 * The language filter: what a member may not write on the message board or
 * put in their profile. It works from word lists in this directory, and
 * asks no service. It is free of `server-only`, since the profile's forms
 * check with it before they send.
 */

/** Why a word is blocked. */
export type BlockedWordKind = 'hateful' | 'sexual';

/** A word or phrase the filter blocks, as it was typed. */
export interface BlockedWord {
  kind: BlockedWordKind;
  word: string;
}

/** Finds the first thing it looks for in folded text, as it was typed. */
type Finder = (text: FoldedText) => string | null;

/** What was matched, as it was typed, and the text on either side of it. */
interface Sighting {
  typed: string;
  before: string;
  after: string;
}

/** Another chord, or a word that announces some, just before: "Dm ", "the chords are ". */
const CHORDS_BEFORE =
  /(?:(?:^|[^\p{L}\p{N}])[A-G][#b]?(?:maj|min|m|sus|dim|aug)?\d?[\s._/-]+|\b(?:[Cc]hords?|[Nn]otes?)(?: (?:are|is|go|goes))?:?\s+)$/u;
/** Another chord just after. "A" by itself is left out, being a word too. */
const CHORD_AFTER =
  /^[\s._/-]+(?!A(?:[^\p{L}\p{N}#]|$))[A-G][#b]?(?:maj|min|m|sus|dim|aug)?\d?(?![\p{L}\p{N}])/u;

/** Letters one by one, in capitals, among other notes, are chords: "C F A G". */
const isChords = ({ typed, before, after }: Sighting): boolean =>
  typed.split(/[^\p{L}\p{N}]+/u).every((note) => /^[A-G]$/.test(note)) &&
  (CHORDS_BEFORE.test(before) || CHORD_AFTER.test(after));

/** Most of what is matched has to be letters, or a catalogue number would read as a word. */
const isSpelled = (match: string): boolean => {
  const letters = match.match(/\p{L}/gu)?.length ?? 0;
  const standIns = match.match(/[\d@$!|+]/g)?.length ?? 0;

  return letters >= 2 && letters >= standIns;
};

/** How much of the text on either side tells what a word is: "the notes are " fits. */
const CONTEXT_LENGTH = 24;

const finderOf =
  (pattern: RegExp, isMeant: (match: string, sighting: Sighting) => boolean): Finder =>
  ({ folded, typed }) => {
    for (const { 0: match, index } of folded.matchAll(pattern)) {
      const end = index + match.length;
      const word = typed(index, end);
      const before = index === 0 ? '' : typed(Math.max(0, index - CONTEXT_LENGTH), index);
      const after =
        end === folded.length ? '' : typed(end, Math.min(folded.length, end + CONTEXT_LENGTH));
      if (isMeant(match, { typed: word, before, after })) {
        return word;
      }
    }

    return null;
  };

const wordFinder = (pattern: RegExp): Finder =>
  finderOf(pattern, (match, sighting) => isSpelled(match) && !isChords(sighting));

/** Stands where an allowed name was: no pattern matches it, and it ends a word. */
const BLANK = '\u0000';

const hatefulWord = wordFinder(wholeWords(HATEFUL_WORDS));
const hatefulPhrase = finderOf(wholePhrases([...HATEFUL_PHRASES, ...ABUSIVE_PHRASES]), () => true);
const sexualPhrase = finderOf(wholePhrases(SEXUAL_PHRASES), () => true);
const sexualWord = wordFinder(wholeWords(SEXUAL_WORDS));
const slurInName = wordFinder(wholeWords(SLURS_IN_NAMES));
const hatefulInside = wordFinder(wordsInside(HATEFUL_INSIDE_USERNAME));
const sexualInside = wordFinder(wordsInside(SEXUAL_INSIDE_USERNAME));

/** A name as the words a pattern is made from. */
const wordsOf = (name: string): string =>
  foldText(name)
    .folded.split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .join(' ');

/** Folded text with what a pattern matches blanked out, so nothing is found there. */
const blankOut = (
  { folded, typed }: FoldedText,
  pattern: RegExp,
  isAllowed: (typed: string) => boolean = () => true
): FoldedText => ({
  folded: folded.replace(pattern, (match: string, index: number) =>
    isAllowed(typed(index, index + match.length)) ? BLANK.repeat(match.length) : match
  ),
  typed,
});

/**
 * What takes the names given out of a text: one word, hyphens and all, only
 * as it is written, more in any case.
 */
const nameBlanker = (names: readonly string[]): ((text: FoldedText) => FoldedText) => {
  const entries = names.map((name) => ({ name, words: wordsOf(name) }));
  const long = entries.filter(({ name }) => name.includes(' ')).map(({ words }) => words);
  const short = entries.filter(({ name, words }) => words !== '' && !name.includes(' '));
  const longPattern = long.length > 0 ? wholeWords(long) : null;
  const shortPattern = short.length > 0 ? wholeWords(short.map(({ words }) => words)) : null;
  const asWritten = new Set(short.map(({ name }) => name));

  return (text) => {
    const rest = longPattern === null ? text : blankOut(text, longPattern);

    return shortPattern === null
      ? rest
      : blankOut(rest, shortPattern, (typed) => asWritten.has(typed));
  };
};

const HARMLESS_PATTERN = wholeWords([...SWEARING, ...HARMLESS_WORDS]);
const withoutAllowedNames = nameBlanker(ALLOWED_NAMES);

/**
 * The first word or phrase in a text that the message board does not allow,
 * hateful ones before sexual ones. Blocked words are looked for whole, so
 * one inside a harmless word is left alone.
 *
 * @param text - Text as its reader would see it, without markup.
 * @param names - Names allowed besides the filter's own, such as the
 *   label's artists. One word is allowed only as written, more in any case.
 */
export const findBlockedWord = (
  text: string,
  names: readonly string[] = []
): BlockedWord | null => {
  // Phrases are read with swearing and harmless words left in, since some hold them.
  const nameless = nameBlanker(names)(withoutAllowedNames(foldText(text)));
  const read = blankOut(nameless, HARMLESS_PATTERN);
  const hateful = hatefulPhrase(nameless) ?? hatefulWord(read);
  if (hateful !== null) {
    return { kind: 'hateful', word: hateful };
  }

  const sexual = sexualPhrase(nameless) ?? sexualWord(read);

  return sexual === null ? null : { kind: 'sexual', word: sexual };
};

/** A neo-Nazi number. */
const HATEFUL_NUMBER = decodeText('MTQ4OA==');

/** The numbers in a username, and each two digits joined to the number after a separator. */
const numbersIn = (username: string): string[] =>
  username.split(/[^\d_-]+/).flatMap((run) => {
    const numbers = run.split(/[_-]+/);

    return numbers.flatMap((number, index) => [
      number,
      number.length === 2 ? number + (numbers.at(index + 1) ?? '') : '',
    ]);
  });

const ALLOWED_INSIDE_PATTERN = wordsInside(ALLOWED_INSIDE_USERNAME);

/** "chris_pics" and "ChrisPics" are pictures, and say so by where the word starts. */
const PICTURES = /(?<=\p{L}{2})[_-]+pics|(?<=\p{Ll}{2})Pics/gu;

/** A username without its separators, and without the harmless words it may hold. */
const inOneWord = (username: string): FoldedText => {
  // "mustafa92" ends in a number, not in a "g" typed as a nine.
  const joined = username.replace(/[_-]+/g, '').replace(/^(mustafa|alfa)\d+$/i, '$1');

  return blankOut(foldText(joined), ALLOWED_INSIDE_PATTERN);
};

/**
 * Why a username is not allowed, or `null` when it is. The strictest of the
 * checks: everyone sees a username, and it has no spaces, so the plainest
 * blocked words are looked for inside longer ones too.
 */
export const usernameRefusalKind = (username: string): BlockedWordKind | null => {
  const words = username.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' ');
  const whole = [words, words.replace(/\d+/g, ' ')].map((text) => findBlockedWord(text)?.kind);

  if (
    numbersIn(username).includes(HATEFUL_NUMBER) ||
    whole.includes('hateful') ||
    hatefulInside(inOneWord(username.replace(PICTURES, ''))) !== null
  ) {
    return 'hateful';
  }

  return whole.includes('sexual') || sexualInside(inOneWord(username)) !== null ? 'sexual' : null;
};

/**
 * Whether a person's name, or a line of their address, holds a slur nobody
 * is called. Only those are looked for: a real name is never refused.
 */
export const hasSlurInName = (name: string): boolean => slurInName(foldText(name)) !== null;
