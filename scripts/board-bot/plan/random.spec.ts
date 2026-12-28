/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { seededRandom } from './random';

describe('seededRandom', () => {
  it('gives the same numbers for the same seed', () => {
    const first = seededRandom('board');
    const second = seededRandom('board');

    expect([first.below(100), first.below(100), first.below(100)]).toEqual([
      second.below(100),
      second.below(100),
      second.below(100),
    ]);
  });

  it('gives other numbers for another seed', () => {
    const numbersOf = (seed: string): number[] => {
      const random = seededRandom(seed);
      return Array.from({ length: 20 }, () => random.below(1000));
    };

    expect(numbersOf('board')).not.toEqual(numbersOf('bot'));
  });

  it('keeps every number below its limit, and reaches each of them', () => {
    const random = seededRandom('range');
    const seen = new Set(Array.from({ length: 500 }, () => random.below(6)));

    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('picks something the list holds', () => {
    const random = seededRandom('pick');

    expect(['a', 'b', 'c']).toContain(random.pick(['a', 'b', 'c']));
  });

  it('refuses to pick from an empty list', () => {
    expect(() => seededRandom('empty').pick([])).toThrow('Nothing to pick from');
  });

  it('shuffles into a new list with the same things in it', () => {
    const things = Array.from({ length: 30 }, (_, index) => index);

    const shuffled = seededRandom('shuffle').shuffled(things);

    expect(shuffled).not.toEqual(things);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(things);
  });

  it('answers yes about as often as asked', () => {
    const random = seededRandom('chance');
    const yes = Array.from({ length: 10_000 }, () => random.chance(0.1)).filter(Boolean).length;

    expect(yes).toBeGreaterThan(900);
    expect(yes).toBeLessThan(1100);
  });
});
