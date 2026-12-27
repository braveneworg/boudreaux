/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { busyMoment, minuteBook, yearBefore } from './calendar';
import { seededRandom } from './random';

const RUN = new Date('2026-12-27T18:00:00Z');
const YEAR = yearBefore(RUN);
const MINUTE = 60_000;

describe('yearBefore', () => {
  it('starts twelve months before the run and ends before it', () => {
    expect(YEAR.from).toEqual(new Date('2025-12-27T18:00:00Z'));
    expect(YEAR.to.getTime()).toBeLessThan(RUN.getTime());
  });

  it('counts from the last day of February in a year without the 29th', () => {
    expect(yearBefore(new Date('2028-02-29T00:00:00Z')).from).toEqual(
      new Date('2027-03-01T00:00:00Z')
    );
  });
});

describe('busyMoment', () => {
  const momentsIn = (span: typeof YEAR, count = 4000): number[] => {
    const random = seededRandom('busy');
    return Array.from({ length: count }, () => busyMoment(span, random).getTime());
  };

  it('stays inside its span', () => {
    const moments = momentsIn(YEAR);

    expect(Math.min(...moments)).toBeGreaterThanOrEqual(YEAR.from.getTime());
    expect(Math.max(...moments)).toBeLessThanOrEqual(YEAR.to.getTime());
  });

  it('is busier towards the end', () => {
    const middle = (YEAR.from.getTime() + YEAR.to.getTime()) / 2;
    const later = momentsIn(YEAR).filter((moment) => moment > middle).length;

    expect(later / 4000).toBeGreaterThan(0.62);
    expect(later / 4000).toBeLessThan(0.78);
  });

  it('is quiet in the small hours of the label’s own time', () => {
    const hours = momentsIn(YEAR).map((moment) =>
      Number(
        new Intl.DateTimeFormat('en-US', {
          hour: 'numeric',
          hourCycle: 'h23',
          timeZone: 'America/New_York',
        }).format(moment)
      )
    );
    const small = hours.filter((hour) => hour >= 3 && hour < 7).length;

    expect(small / 4000).toBeLessThan(0.08);
  });

  it('answers with the end of a span too short to choose in', () => {
    const at = new Date('2026-05-01T00:00:00Z');

    expect(busyMoment({ from: at, to: at }, seededRandom('x'))).toEqual(at);
  });
});

describe('minuteBook', () => {
  it('moves a member’s second post out of a minute they already posted in', () => {
    const book = minuteBook();
    const at = new Date('2026-06-01T10:00:10Z');

    expect(book.claim('side-b-bot', at)).toEqual(at);
    expect(book.claim('side-b-bot', at).getTime()).toBe(at.getTime() + MINUTE);
  });

  it('lets two members post in one minute', () => {
    const book = minuteBook();
    const at = new Date('2026-06-01T10:00:10Z');

    book.claim('side-b-bot', at);

    expect(book.claim('low-end-bot', at)).toEqual(at);
  });

  it('knows the minutes of what is already on the board', () => {
    const at = new Date('2026-06-01T10:00:10Z');
    const book = minuteBook([{ author: 'side-b-bot', at }]);

    expect(book.claim('side-b-bot', at).getTime()).toBe(at.getTime() + MINUTE);
  });
});
