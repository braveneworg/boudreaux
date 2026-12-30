/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { formatBoardAge, formatBoardMoment } from './board-time';

const ZONE = 'America/New_York';
// 10:45 AM on Thursday, December 17, 2026 in New York.
const NOW = new Date('2026-12-17T15:45:00.000Z');

describe('formatBoardMoment', () => {
  it.each([
    ['earlier today', '2026-12-17T15:02:00.000Z', 'Today at 10:02 AM'],
    ['just after midnight today', '2026-12-17T05:01:00.000Z', 'Today at 12:01 AM'],
    ['yesterday evening', '2026-12-17T02:14:00.000Z', 'Yesterday at 9:14 PM'],
    ['earlier this year', '2026-12-13T02:14:00.000Z', 'Dec 12, 2026 at 9:14 PM'],
    ['another year', '2025-03-01T17:30:00.000Z', 'Mar 1, 2025 at 12:30 PM'],
  ])('writes a moment %s', (_name, iso, text) => {
    expect(formatBoardMoment(iso, NOW, ZONE)).toBe(text);
  });

  it('reads the day in the reader’s time zone, not in UTC', () => {
    // 11:30 PM on the 16th in New York is already the 17th in UTC.
    expect(formatBoardMoment('2026-12-17T04:30:00.000Z', NOW, ZONE)).toBe('Yesterday at 11:30 PM');
    expect(formatBoardMoment('2026-12-17T04:30:00.000Z', NOW, 'UTC')).toBe('Today at 4:30 AM');
  });

  it('answers nothing for a moment that is not one', () => {
    expect(formatBoardMoment('soon', NOW, ZONE)).toBe('');
  });
});

describe('formatBoardAge', () => {
  it.each([
    ['seconds ago', '2026-12-17T15:44:40.000Z', 'Just now'],
    ['a minute ago', '2026-12-17T15:44:00.000Z', '1 min ago'],
    ['minutes ago', '2026-12-17T15:33:00.000Z', '12 min ago'],
    ['an hour ago', '2026-12-17T14:45:00.000Z', '1 hr ago'],
    ['hours ago, today', '2026-12-17T12:10:00.000Z', '3 hr ago'],
    ['yesterday', '2026-12-16T20:00:00.000Z', 'Yesterday'],
    // The year is written whichever year it is: the present's is not read.
    ['before yesterday', '2026-12-11T20:00:00.000Z', 'Dec 11, 2026'],
  ])('writes an age of %s', (_name, iso, text) => {
    expect(formatBoardAge(iso, NOW, ZONE)).toBe(text);
  });

  it('counts the last hour in minutes even across midnight', () => {
    const justPastMidnight = new Date('2026-12-17T05:10:00.000Z');

    expect(formatBoardAge('2026-12-17T04:40:00.000Z', justPastMidnight, ZONE)).toBe('30 min ago');
  });

  it('calls a moment the clock puts in the future just now', () => {
    expect(formatBoardAge('2026-12-17T15:46:00.000Z', NOW, ZONE)).toBe('Just now');
  });

  it('answers nothing for a moment that is not one', () => {
    expect(formatBoardAge('', NOW, ZONE)).toBe('');
  });
});
