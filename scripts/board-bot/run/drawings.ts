/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { SeededRandom } from '../plan/random';

/** A picture a bot drew, and what it shows for those who cannot see it. */
export interface Drawing {
  svg: string;
  alt: string;
}

const WIDTH = 960;
const HEIGHT = 720;
const INK = '#111111';

const PAPERS = [
  '#f7f2e4',
  '#ffe14d',
  '#ffb3c7',
  '#9fe3e0',
  '#ffb35c',
  '#b7e08a',
  '#d9b8f0',
] as const;
const COLOURS = ['#e4362b', '#1f6fb2', '#1b8f5a', '#f08a24', '#8445a8', '#111111'] as const;

/** Shapes on the paper, with what they add up to. */
type Subject = (random: SeededRandom) => { shapes: string; name: string };

const each = (count: number, draw: (index: number) => string): string =>
  Array.from({ length: count }, (_, index) => draw(index)).join('');

const circle = (x: number, y: number, radius: number, fill: string): string =>
  `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" stroke="${INK}" stroke-width="6"/>`;

const box = (
  [x, y, width, height]: readonly [number, number, number, number],
  fill: string
): string =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" stroke="${INK}" stroke-width="6"/>`;

const record: Subject = (random) => {
  const x = 380 + random.below(200);
  const grooves = 5 + random.below(6);
  const ring = (index: number): string =>
    `<circle cx="${x}" cy="360" r="${120 + index * 18}" fill="none" stroke="#555555" stroke-width="2"/>`;
  return {
    shapes: `${circle(x, 360, 290, INK)}${each(grooves, ring)}${circle(x, 360, 100, random.pick(COLOURS))}${circle(x, 360, 12, '#ffffff')}`,
    name: 'a record',
  };
};

const cassette: Subject = (random) => {
  const colour = random.pick(COLOURS);
  const y = 190 + random.below(60);
  return {
    shapes: `${box([180, y, 600, 370], colour)}${box([240, y + 50, 480, 190], '#ffffff')}${circle(370, y + 145, 52, INK)}${circle(590, y + 145, 52, INK)}${circle(370, y + 145, 18, '#ffffff')}${circle(590, y + 145, 18, '#ffffff')}${box([330, y + 290, 300, 80], '#dddddd')}`,
    name: 'a cassette',
  };
};

const hills: Subject = (random) => {
  const hill = (index: number): string => {
    const x = random.below(700);
    return `<ellipse cx="${x + 120}" cy="${660 + index * 30}" rx="${260 + random.below(200)}" ry="${150 + random.below(120)}" fill="${random.pick(COLOURS)}" stroke="${INK}" stroke-width="6"/>`;
  };
  return {
    shapes: `${circle(160 + random.below(640), 190, 90 + random.below(50), '#ffd000')}${each(4, hill)}`,
    name: 'a sun over hills',
  };
};

const speakers: Subject = (random) => {
  const count = 2 + random.below(3);
  const colour = random.pick(COLOURS);
  const speaker = (index: number): string => {
    const x = 90 + index * 210;
    return `${box([x, 170, 180, 400], colour)}${circle(x + 90, 270, 48, '#ffffff')}${circle(x + 90, 440, 72, INK)}`;
  };
  return { shapes: each(count, speaker), name: `${count} speakers in a row` };
};

const stripes: Subject = (random) => {
  const count = 6 + random.below(8);
  const width = WIDTH / count;
  const stripe = (index: number): string => {
    const height = 80 + random.below(560);
    return box([index * width + 8, HEIGHT - height, width - 16, height], random.pick(COLOURS));
  };
  return { shapes: each(count, stripe), name: 'bars like a meter in the red' };
};

const lightning: Subject = (random) => {
  const x = 260 + random.below(260);
  const bolt = `M${x + 180} 60 L${x} 380 H${x + 130} L${x + 60} 660 L${x + 320} 290 H${x + 180} L${x + 270} 60 Z`;
  const dot = (): string =>
    circle(
      40 + random.below(880),
      40 + random.below(640),
      10 + random.below(24),
      random.pick(COLOURS)
    );
  return {
    shapes: `${each(10, dot)}<path d="${bolt}" fill="#ffd000" stroke="${INK}" stroke-width="10"/>`,
    name: 'a lightning bolt',
  };
};

const SUBJECTS: readonly Subject[] = [record, cassette, hills, speakers, stripes, lightning];

/**
 * Draws a picture of simple shapes, as a zine's cover might have. The bots
 * have no photos to share: a real one would be somebody's.
 */
export const drawing = (random: SeededRandom): Drawing => {
  const paper = random.pick(PAPERS);
  const { shapes, name } = random.pick(SUBJECTS)(random);
  return {
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
      `<rect width="${WIDTH}" height="${HEIGHT}" fill="${paper}"/>${shapes}</svg>`,
    alt: `A drawing of ${name}`,
  };
};
