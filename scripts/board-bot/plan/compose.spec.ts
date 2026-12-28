/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { BOARD_MESSAGE_MAX } from '@/lib/constants/board';
import { findBlockedWord } from '@/lib/language-filter/language-filter';
import { SLUR } from '@/test-utils/blocked-words';

import { ARTISTS } from '../phrases/catalogue';
import { TOPIC_WORDS } from '../phrases/words';
import { bodyText } from './body';
import { composeReply, composeThread, composeUnwanted, composeWithLink } from './compose';
import { seededRandom } from './random';

import type { TopicWords } from '../phrases/topic-words';

const YEAR_END = new Date('2026-12-20T12:00:00Z');
const NAMES = ['side-b-bot', 'crate-bot'];
const wordsOf = (wanted: string): TopicWords => {
  const words = TOPIC_WORDS.find(({ category }) => category === wanted);
  if (!words) throw new Error(`No words for ${wanted}`);
  return words;
};

const threadsOf = (count: number, at = YEAR_END): string[] => {
  const random = seededRandom('threads');
  const words = wordsOf('REVIEWS');
  return Array.from({ length: count }, () =>
    bodyText(composeThread({ words, at, others: NAMES, random }))
  );
};

describe('composeThread', () => {
  it('says something different nearly every time', () => {
    const texts = threadsOf(230);

    expect(new Set(texts).size).toBeGreaterThan(225);
  });

  it('fills every slot, and stays short of the board’s limit', () => {
    const texts = threadsOf(500);

    expect(texts.filter((text) => /[<>{}|]/.test(text))).toEqual([]);
    expect(Math.max(...texts.map((text) => text.length))).toBeLessThan(BOARD_MESSAGE_MAX / 4);
  });

  it('names no record before it was out', () => {
    const texts = threadsOf(500, new Date('2026-01-10T00:00:00Z'));

    expect(texts.filter((text) => /Afterlife|Such A High Horse/.test(text))).toEqual([]);
    expect(texts.some((text) => text.includes('As Dark As Today'))).toBe(true);
  });

  it('sometimes names another member, and only one it was given', () => {
    const named = threadsOf(500).flatMap((text) => text.match(/@[\w-]+/g) ?? []);

    expect([...new Set(named)].sort()).toEqual(['@crate-bot', '@side-b-bot']);
  });

  it('uses bold, italics, emoji and paragraphs now and then', () => {
    const random = seededRandom('marks');
    const bodies = Array.from({ length: 400 }, () =>
      composeThread({ words: wordsOf('GENERAL'), at: YEAR_END, others: NAMES, random })
    );
    const segments = bodies.flat();

    expect(segments.some((part) => part.kind === 'text' && part.mark === 'bold')).toBe(true);
    expect(segments.some((part) => part.kind === 'text' && part.mark === 'italic')).toBe(true);
    expect(segments.some((part) => part.kind === 'paragraph')).toBe(true);
    expect(bodies.some((body) => /\p{Extended_Pictographic}/u.test(bodyText(body)))).toBe(true);
    expect(segments.some((part) => part.kind === 'link')).toBe(false);
  });
});

describe('composeReply', () => {
  it('answers in a sentence or two, and may name who it answers', () => {
    const random = seededRandom('replies');
    const texts = Array.from({ length: 300 }, () =>
      bodyText(composeReply({ to: 'side-b-bot', random }))
    );

    expect(texts.filter((text) => /[<>{}|]/.test(text))).toEqual([]);
    expect(new Set(texts).size).toBeGreaterThan(150);
    expect(texts.some((text) => text.startsWith('@side-b-bot '))).toBe(true);
    expect(texts.some((text) => !text.includes('@'))).toBe(true);
  });
});

describe('composeWithLink', () => {
  it('ends with the address of what it names', () => {
    const body = composeWithLink({
      subject: {
        kind: 'video',
        name: 'Black Crown',
        by: 'Oscar Goldman',
        link: 'https://x.test/v',
      },
      random: seededRandom('link'),
    });

    expect(bodyText(body)).toMatch(/Black Crown.*Oscar Goldman/);
    expect(body.at(-1)).toEqual({ kind: 'link', url: 'https://x.test/v' });
  });
});

describe('composeUnwanted', () => {
  it('leads to an address that belongs to nobody', () => {
    const body = composeUnwanted(seededRandom('unwanted'));

    expect(body.at(-1)).toEqual({
      kind: 'link',
      url: expect.stringMatching(/^https:\/\/example\.com\//),
    });
  });
});

describe('every kind of message', () => {
  it('passes the board’s language filter', () => {
    const random = seededRandom('language');
    const names = ARTISTS.map(({ name }) => name);
    const texts = Array.from({ length: 300 }, () => [
      bodyText(composeReply({ to: 'side-b-bot', random })),
      bodyText(composeUnwanted(random)),
    ]).flat();

    // Each text once, all in one: read one by one they take a slow machine seconds.
    const everythingSaid = [...new Set(texts)].join('\n');

    expect(findBlockedWord(everythingSaid, names)).toBeNull();
    expect(findBlockedWord(`${everythingSaid}\n${SLUR}`, names)).not.toBeNull();
  });
});
