/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { shares, targetsFor, withinReach } from './targets';

describe('targetsFor', () => {
  it('is what the owner asked for at 10,000 threads', () => {
    expect(targetsFor(10_000)).toEqual({
      threads: 10_000,
      replies: 3_000,
      votes: 8_000,
      links: 475,
      pictures: 200,
      unwanted: 25,
    });
  });

  it('shrinks with a small run, and keeps at least one of everything', () => {
    expect(targetsFor(88)).toEqual({
      threads: 88,
      replies: 26,
      votes: 70,
      links: 4,
      pictures: 1,
      unwanted: 1,
    });
  });
});

describe('shares', () => {
  it('splits a number into parts that differ by one at most', () => {
    const parts = shares(10_000, 44);

    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(10_000);
    expect([...new Set(parts)].sort()).toEqual([227, 228]);
  });
});

describe('withinReach', () => {
  it('asks for all of it when there are threads enough to answer', () => {
    expect(withinReach(targetsFor(1000), { open: 960, clips: 33 })).toEqual({
      ...targetsFor(1000),
      clips: 33,
    });
  });

  it('asks for no answers to the clips of today, nor for more clips than threads', () => {
    expect(withinReach(targetsFor(20), { open: 0, clips: 33 })).toMatchObject({
      clips: 20,
      replies: 0,
      votes: 0,
    });
  });
});
