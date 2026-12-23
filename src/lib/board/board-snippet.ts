/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A cut of a message's words: `match` is the part to mark, empty when the words do not say the term. */
export interface BoardSnippet {
  before: string;
  match: string;
  after: string;
}

/** How much is kept before the term, so the reader sees what it follows. */
const LEAD_CHARS = 30;
/** How much is kept after the term: about two lines on a phone. */
const TAIL_CHARS = 120;
/** How much of a message is kept when it does not say the term. */
const START_CHARS = 150;
const MORE = '…';
/** What a search for one member's messages starts with. */
const MEMBER_MARK = '@';

const cut = (text: string, most: number): string =>
  text.length > most ? `${text.slice(0, most)}${MORE}` : text;

/** The words before the term: the last few, from the start of a word. */
const leadOf = (text: string): string => {
  if (text.length <= LEAD_CHARS) return text;
  const kept = text.slice(-LEAD_CHARS);
  const space = kept.indexOf(' ');
  return `${MORE}${space === -1 ? kept : kept.slice(space + 1)}`;
};

/**
 * Where the text first says the words, whatever the case. Each place is
 * read from the text itself: lowercasing can change how long a letter is,
 * so a place found in a lowercased copy may be another place in the text.
 */
const firstIndexOf = (text: string, words: string): number => {
  const wanted = words.toLowerCase();
  const last = text.length - words.length;
  for (let at = 0; at <= last; at += 1) {
    if (text.slice(at, at + words.length).toLowerCase() === wanted) return at;
  }
  return -1;
};

/**
 * Cuts a message's plain text around the first place it says the search
 * term, whatever the case, for a search preview. A message found another
 * way (by its author or its topic) gives its start, with nothing to mark.
 *
 * @param bodyText - The message's words as plain text.
 * @param term - What the reader searched for, read as the search reads it:
 * `@name` asks for a member's messages, so no words are looked for.
 * @returns The words before the term, the term as the message wrote it,
 * and the words after it.
 */
export const boardSnippetOf = (bodyText: string, term: string): BoardSnippet => {
  const text = bodyText.replaceAll(/\s+/g, ' ').trim();
  const words = term.trim();
  const isSaid = words !== '' && !words.startsWith(MEMBER_MARK);
  const at = isSaid ? firstIndexOf(text, words) : -1;
  if (at === -1) return { before: cut(text, START_CHARS), match: '', after: '' };

  const end = at + words.length;
  return {
    before: leadOf(text.slice(0, at)),
    match: text.slice(at, end),
    after: cut(text.slice(end), TAIL_CHARS),
  };
};
