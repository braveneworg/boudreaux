/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { seededRandom } from '../plan/random';
import { countVariants, expandPhrase } from './expand';

const everyVariant = (phrase: string, slots = {}): string[] => {
  const random = seededRandom(phrase);
  return [
    ...new Set(Array.from({ length: 400 }, () => expandPhrase(phrase, slots, random))),
  ].sort();
};

describe('expandPhrase', () => {
  it('leaves a phrase with nothing to choose as it is', () => {
    expect(everyVariant('Side B first.')).toEqual(['Side B first.']);
  });

  it('chooses one of the words between braces', () => {
    expect(everyVariant('I {love|like} it.')).toEqual(['I like it.', 'I love it.']);
  });

  it('may choose nothing', () => {
    expect(everyVariant('It is {|very }loud.')).toEqual(['It is loud.', 'It is very loud.']);
  });

  it('fills a named slot from its list', () => {
    expect(everyVariant('Start with <record>.', { record: ['One', 'Two'] })).toEqual([
      'Start with One.',
      'Start with Two.',
    ]);
  });

  it('fills a slot inside a choice', () => {
    expect(everyVariant('{Play <record>|Skip it}.', { record: ['One'] })).toEqual([
      'Play One.',
      'Skip it.',
    ]);
  });

  it('refuses a slot nothing fills', () => {
    expect(() => expandPhrase('Start with <record>.', {}, seededRandom('x'))).toThrow(
      'Nothing fills <record>'
    );
  });
});

describe('countVariants', () => {
  it('multiplies the choices of a phrase', () => {
    expect(countVariants('{A|B} and {C|D|E}.')).toBe(6);
  });
});
