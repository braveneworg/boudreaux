/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { seededRandom } from '../plan/random';
import { drawing } from './drawings';

describe('drawing', () => {
  const drawings = Array.from({ length: 60 }, (_, index) => drawing(seededRandom(`d${index}`)));

  it('is an SVG of one size, and says what it shows', () => {
    expect(
      drawings.filter(({ svg }) => !svg.startsWith('<svg xmlns=') || !svg.endsWith('</svg>'))
    ).toEqual([]);
    expect(drawings.filter(({ alt }) => !alt.startsWith('A drawing of '))).toEqual([]);
  });

  it('hardly ever comes out the same twice', () => {
    expect(new Set(drawings.map(({ svg }) => svg)).size).toBe(60);
  });

  it('has no words in it, and reaches for nothing outside it', () => {
    expect(drawings.filter(({ svg }) => /<text|<image|href|url\(/.test(svg))).toEqual([]);
  });

  it('is the same drawing for the same seed', () => {
    expect(drawing(seededRandom('d1'))).toEqual(drawings[1]);
  });
});
