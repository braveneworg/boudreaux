/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_DESCRIPTION_MAX, BOARD_TITLE_MAX, normalizeBoardTag } from '@/lib/constants/board';
import { BOARD_CATEGORIES } from '@/lib/constants/board-categories';
import { findBlockedWord } from '@/lib/language-filter/language-filter';
import { SLUR } from '@/test-utils/blocked-words';

import { ARTISTS } from './catalogue';
import { countVariants } from './expand';
import { TOPIC_WORDS } from './words';

const LABEL_NAMES = ARTISTS.map(({ name }) => name);
const everyPhrase = TOPIC_WORDS.flatMap(({ lines, asks }) => [...lines, ...asks]);

/** A phrase read each way its choices allow, a slot left as the word it names. */
const readingsOf = (phrase: string): string[] => {
  const choice = /\{([^{}]*)\}/.exec(phrase);
  return choice
    ? (choice[1] ?? '').split('|').flatMap((side) => readingsOf(phrase.replace(choice[0], side)))
    : [phrase];
};

describe('the words of the 44 topics', () => {
  it('has one topic for each category, in the board’s order', () => {
    expect(TOPIC_WORDS.map(({ category }) => category)).toEqual(BOARD_CATEGORIES);
  });

  it('uses 44 tags, at most five a topic, each as the board stores it', () => {
    const tags = TOPIC_WORDS.flatMap((topic) => topic.tags);

    expect(new Set(tags).size).toBe(44);
    expect(Math.max(...TOPIC_WORDS.map((topic) => topic.tags.length))).toBeLessThanOrEqual(5);
    expect(tags.map(normalizeBoardTag)).toEqual(tags);
  });

  it('keeps every title and description within the board’s limits, none twice', () => {
    const titles = TOPIC_WORDS.map(({ title }) => title);

    expect(new Set(titles).size).toBe(44);
    expect(titles.filter((title) => title.length > BOARD_TITLE_MAX)).toEqual([]);
    expect(
      TOPIC_WORDS.filter(({ description }) => description.length > BOARD_DESCRIPTION_MAX)
    ).toEqual([]);
  });

  it('has enough to say in every topic', () => {
    const thin = TOPIC_WORDS.filter(({ lines, asks }) => {
      const readings = lines.reduce((sum, line) => sum + countVariants(line), 0);
      return lines.length < 10 || asks.length < 5 || readings < 40;
    });

    expect(thin.map(({ category }) => category)).toEqual([]);
  });

  it('names no slot but the three that are filled', () => {
    const slots = everyPhrase.flatMap((phrase) => phrase.match(/<[^>]*>/g) ?? []);

    expect([...new Set(slots)].sort()).toEqual(['<artist>', '<record>', '<video>']);
  });

  describe('the board’s language filter', () => {
    /** All a topic can say, in one text: read one by one, the phrases take a slow machine 5 seconds. */
    const everythingSaid = TOPIC_WORDS.map(({ title, description, lines, asks }) =>
      [title, description, ...[...lines, ...asks].flatMap(readingsOf)].join('\n')
    );
    const refusedIn = (texts: string[]) =>
      texts.map((text) => findBlockedWord(text, LABEL_NAMES)).filter((word) => word !== null);

    it('refuses nothing in any topic, whichever way it is read', () => {
      expect(refusedIn(everythingSaid)).toEqual([]);
    });

    it('would refuse one bad phrase among all the others of a topic', () => {
      const [first = ''] = everythingSaid;

      expect(refusedIn([`${first}\n${SLUR}\n${first}`])).toHaveLength(1);
    });
  });

  it('reads as one sentence each way: no doubled or missing space, no brace left over', () => {
    const rough = everyPhrase
      .flatMap(readingsOf)
      .filter((text) => / {2}| [.,?!:]|[{}|]|^\s|\s$/.test(text) || !/[.?!]$/.test(text));

    expect(rough).toEqual([]);
  });

  it('starts every sentence with a capital, a number or a name', () => {
    const lowered = everyPhrase.flatMap(readingsOf).filter((text) => !/^[A-Z0-9<]/.test(text));

    expect(lowered).toEqual([]);
  });
});
