/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Chance that repeats: the same seed gives the same choices in the same
 * order, so a plan made twice from one board is the same plan, and a test
 * of it never changes its mind.
 */
export interface SeededRandom {
  /** A number from 0 up to but not including 1. */
  fraction: () => number;
  /** A whole number from 0 up to but not including `limit`. */
  below: (limit: number) => number;
  /** One of the things in a list. @throws When it holds none. */
  pick: <T>(from: readonly T[]) => T;
  /** The same things in another order, in a list of their own. */
  shuffled: <T>(from: readonly T[]) => T[];
  /** Yes, this often: 0 never, 1 always. */
  chance: (odds: number) => boolean;
}

const HASH_START = 0x811c9dc5;
const HASH_PRIME = 0x01000193;

/** A seed's text as one 32-bit number (FNV-1a). */
const hashOf = (seed: string): number =>
  [...seed].reduce(
    (hash, letter) => Math.imul(hash ^ (letter.codePointAt(0) ?? 0), HASH_PRIME),
    HASH_START
  );

const STEP = 0x6d2b79f5;
const RANGE = 2 ** 32;

/** Seeded chance (mulberry32). Not for secrets. */
export const seededRandom = (seed: string): SeededRandom => {
  let state = hashOf(seed);

  const fraction = (): number => {
    state = (state + STEP) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / RANGE;
  };
  const below = (limit: number): number => Math.floor(fraction() * limit);

  return {
    fraction,
    below,
    chance: (odds) => fraction() < odds,
    pick: (from) => {
      const chosen = from.at(below(from.length));
      if (chosen === undefined) throw new Error('Nothing to pick from');
      return chosen;
    },
    shuffled: (from) =>
      from
        .map((thing) => ({ thing, place: fraction() }))
        .sort((left, right) => left.place - right.place)
        .map(({ thing }) => thing),
  };
};
