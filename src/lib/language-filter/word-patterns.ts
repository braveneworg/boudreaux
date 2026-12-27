/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What passes for a letter when it is typed in its place. */
const STAND_INS: ReadonlyMap<string, string> = new Map([
  ['a', '4@'],
  ['b', '8'],
  ['e', '3'],
  ['g', '9'],
  ['i', '1!|'],
  ['l', '1|'],
  ['o', '0'],
  ['s', '5$'],
  ['t', '7+'],
]);

const WORD_START = String.raw`(?<![\p{L}\p{N}])`;
const WORD_END = String.raw`(?![\p{L}\p{N}])`;
/** Marks that may sit between two letters of one word: "r.e.c", "re-cord". */
const INSIDE_WORD = '[._~-]{0,2}';
/** What separates two words. Not the blank left where an allowed name was. */
const SEPARATOR = String.raw`[^\p{L}\p{N}\0]`;
const BETWEEN_WORDS = `${SEPARATOR}{0,3}`;
/** What stands between letters typed one by one: "r e c", "r/e/c". */
const BETWEEN_LETTERS = String.raw`[\s._*~()/-]{1,3}`;

const oneOf = (letter: string): string => `[${letter}${STAND_INS.get(letter) ?? ''}]`;

/**
 * The letters of a word: each itself or a stand-in, drawn out as far as
 * folded text goes. An asterisk hides any but the first and the last, which
 * may be emphasis typed round a word. A doubled letter is asked for twice,
 * so "moon" needs its two. Every count is bounded, so no text makes a
 * pattern try for long.
 */
const joinedPattern = (word: string): string =>
  [...word]
    .map((letter, index, all) => {
      // The first of a pair takes one, and leaves the rest to the second.
      const drawnOut = letter === all.at(index + 1) ? oneOf(letter) : `${oneOf(letter)}{1,3}`;
      const isEdge = index === 0 || index === all.length - 1;

      return isEdge ? drawnOut : String.raw`(?:${drawnOut}|\*)`;
    })
    .join(INSIDE_WORD);

const spacedPattern = (word: string): string => {
  const letters = [...word].map(oneOf).join(BETWEEN_LETTERS);

  // Nothing else may be spelled on after it: a longer word may start with the letters of a blocked one.
  return String.raw`${letters}(?:${BETWEEN_LETTERS}[s5$z])?(?!${BETWEEN_LETTERS}[\p{L}\p{N}]${WORD_END})`;
};

const entryPattern = (entry: string): string => {
  const words = entry.split(' ');
  const joined = `${words.map(joinedPattern).join(BETWEEN_WORDS)}[s5$z]{0,3}`;

  return words.length === 1 ? `${joined}|${spacedPattern(entry)}` : joined;
};

// A source is the lists beside this file, or names reduced to their letters and
// digits (`wordsOf`): nothing a member writes becomes a pattern.
const compile = (source: string): RegExp => new RegExp(source, 'gu');

/**
 * Where a clause starts, for the source of a phrase: the text's start, or
 * after a mark that is no comma. The blank left by an allowed name is none.
 */
export const CLAUSE_START = String.raw`(?<=(?:^|[^\p{L}\p{N}\0\s,])\s*)`;
/** Where a clause ends: before a mark, or at the text's end. */
export const CLAUSE_END = String.raw`(?=\s*(?:[^\p{L}\p{N}\s]|$))`;

/** A pattern for any of the words given, whole, with their plurals and disguises. */
export const wholeWords = (words: readonly string[]): RegExp =>
  compile(`${WORD_START}(?:${words.map(entryPattern).join('|')})${WORD_END}`);

/** A pattern for any of the words given wherever they stand, disguised too. */
export const wordsInside = (words: readonly string[]): RegExp =>
  compile(words.map(joinedPattern).join('|'));

/** A pattern for any of the phrases given, their spaces standing for what separates two words. */
export const wholePhrases = (phrases: readonly string[]): RegExp =>
  compile(`${WORD_START}(?:${phrases.join('|').replaceAll(' ', `${SEPARATOR}{1,3}`)})${WORD_END}`);
