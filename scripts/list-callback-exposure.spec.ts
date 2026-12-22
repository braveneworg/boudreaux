/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { formatReport, parseWindow } from './list-callback-exposure';

const FROM = new Date('2026-07-05T23:26:52.000Z');
const TO = new Date('2026-09-27T00:00:00.000Z');

describe('parseWindow', () => {
  it('parses --from and --to as ISO dates', () => {
    expect(parseWindow(['--from', FROM.toISOString(), '--to', TO.toISOString()])).toEqual({
      from: FROM,
      to: TO,
    });
  });

  it.each([
    ['missing --from', ['--to', TO.toISOString()]],
    ['missing --to', ['--from', FROM.toISOString()]],
    ['an invalid date', ['--from', 'yesterday', '--to', TO.toISOString()]],
    [
      'a window that ends before it starts',
      ['--from', TO.toISOString(), '--to', FROM.toISOString()],
    ],
  ])('throws on %s', (_label, argv) => {
    expect(() => parseWindow(argv)).toThrow();
  });
});

describe('formatReport', () => {
  it('prints the window, the count, and one line per artist', () => {
    const report = formatReport(
      [
        {
          artistId: 'a1',
          slug: 'ceschi',
          displayName: 'Ceschi',
          bioGeneratedAt: new Date('2026-08-01T00:00:00.000Z'),
          linkedImagesInWindow: 2,
        },
      ],
      { from: FROM, to: TO }
    );

    expect(report).toBe(
      [
        `Callback exposure ${FROM.toISOString()} → ${TO.toISOString()}: 1 artist(s)`,
        '- ceschi (Ceschi): bio 2026-08-01T00:00:00.000Z, linked images 2',
      ].join('\n')
    );
  });
});
