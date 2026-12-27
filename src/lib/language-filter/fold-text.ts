/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Text as the language filter reads it, with a way back to what was typed:
 * lower case, without accents, invisible characters or apostrophes, letters
 * that only look Latin made Latin, and no character more than three times in
 * a row, asterisks aside: each hides one letter.
 */
export interface FoldedText {
  folded: string;
  /** What was typed for a stretch of `folded`. */
  typed: (start: number, end: number) => string;
}

const SMALL_CAPITALS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ';
const SMALL_CAPITALS_READ = 'abcdefghijklmnoprstuvwyz';

/** Letters of other scripts, and Latin ones no accent comes off, that pass for a plain letter. */
const LOOKALIKES: ReadonlyMap<string, string> = new Map([
  ...[...SMALL_CAPITALS].map(
    (letter, index) => [letter, SMALL_CAPITALS_READ.charAt(index)] as const
  ),
  ...[...'аәαɑ'].map((letter) => [letter, 'a'] as const),
  ...[...'сϲ'].map((letter) => [letter, 'c'] as const),
  ...[...'еєε'].map((letter) => [letter, 'e'] as const),
  ...[...'іıιɩ'].map((letter) => [letter, 'i'] as const),
  ...[...'оοøσ'].map((letter) => [letter, 'o'] as const),
  ...[...'кκ'].map((letter) => [letter, 'k'] as const),
  ...[...'уγ'].map((letter) => [letter, 'y'] as const),
  ['ԁ', 'd'],
  ['đ', 'd'],
  ['ɡ', 'g'],
  ['һ', 'h'],
  ['ј', 'j'],
  ['ł', 'l'],
  ['ո', 'n'],
  ['η', 'n'],
  ['р', 'p'],
  ['ρ', 'p'],
  ['ѕ', 's'],
  ['т', 't'],
  ['τ', 't'],
  ['υ', 'u'],
  ['ѵ', 'v'],
  ['ν', 'v'],
  ['х', 'x'],
]);

/** What is read as not there: accents, invisible characters, and apostrophes. */
const DROPPED = /[\p{M}\p{Cf}'’‘ʼ`´]/u;

/** The most of one character in a row that is read; it bounds what a pattern can try. */
const LONGEST_RUN = 3;

/** One letter of folded text, and the stretch of what was typed that it came from. */
interface FoldedLetter {
  letter: string;
  start: number;
  end: number;
}

/** What was typed, as single letters a pattern reads, each knowing where it was. */
const lettersOf = (text: string): FoldedLetter[] => {
  let end = 0;

  return [...text].flatMap((character) => {
    const start = end;
    end += character.length;

    return [...character.normalize('NFKD').toLowerCase()].map((part) => ({
      letter: LOOKALIKES.get(part) ?? part,
      start,
      end,
    }));
  });
};

/** Whether a letter only draws out a run already as long as is read. An asterisk hides a letter each. */
const isRunOn = (letter: string, before: readonly FoldedLetter[]): boolean =>
  letter !== '*' &&
  before.length >= LONGEST_RUN &&
  before.slice(-LONGEST_RUN).every((last) => last.letter === letter);

/**
 * Fold text for the filter.
 *
 * @param text - What was typed.
 */
export const foldText = (text: string): FoldedText => {
  const kept: FoldedLetter[] = [];
  for (const part of lettersOf(text)) {
    const last = kept.at(-1);
    if (!DROPPED.test(part.letter) && !isRunOn(part.letter, kept)) {
      kept.push(part);
    } else if (last !== undefined) {
      // Not read, and still part of the word it was typed in.
      last.end = part.end;
    }
  }

  // One place for each UTF-16 unit, as a pattern counts them.
  const places = kept.flatMap((part) => Array.from({ length: part.letter.length }, () => part));

  return {
    folded: kept.map(({ letter }) => letter).join(''),
    typed: (start, end) => text.slice(places.at(start)?.start, places.at(end - 1)?.end),
  };
};
