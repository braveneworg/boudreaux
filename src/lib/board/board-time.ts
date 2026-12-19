/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * How the message board writes a moment: in the reader's own time zone,
 * with today and yesterday named. Pure: the present and the time zone are
 * arguments, so a caller renders the same text for the same inputs.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A moment's calendar day in a time zone, as `YYYY-MM-DD`. */
const dayOf = (moment: Date, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(moment);

/** The calendar day before a `YYYY-MM-DD` day. */
const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) - DAY_MS).toISOString().slice(0, 10);

const clockOf = (moment: Date, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(moment);

/** "Dec 12, 2026", or "Dec 12" when `year` is false. */
const dateOf = (moment: Date, year: boolean, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    ...(year && { year: 'numeric' }),
  }).format(moment);

/** A moment's day beside the present's: today, yesterday, or neither. */
const nearDay = (moment: Date, now: Date, timeZone?: string): 'today' | 'yesterday' | null => {
  const day = dayOf(moment, timeZone);
  const today = dayOf(now, timeZone);
  if (day === today) {
    return 'today';
  }

  return day === dayBefore(today) ? 'yesterday' : null;
};

/**
 * When a topic was started or a message posted, in full: "Today at 10:02
 * AM", "Yesterday at 9:14 PM", "Dec 12, 2026 at 9:14 PM".
 *
 * @param iso - The moment, as an ISO string.
 * @param now - The present.
 * @param timeZone - An IANA time zone; the runtime's own when omitted.
 * @returns The text, or `''` for a string that is no moment.
 */
export const formatBoardMoment = (iso: string, now: Date, timeZone?: string): string => {
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) {
    return '';
  }

  const near = nearDay(moment, now, timeZone);
  const clock = clockOf(moment, timeZone);
  if (near === 'today') {
    return `Today at ${clock}`;
  }

  return near === 'yesterday'
    ? `Yesterday at ${clock}`
    : `${dateOf(moment, true, timeZone)} at ${clock}`;
};

/**
 * How long ago a topic was started, as its row in the list says it: "Just
 * now", "12 min ago", "3 hr ago", "Yesterday", "Dec 11", "Nov 30, 2025".
 * The last hour is counted in minutes whatever the day; after that the
 * calendar day decides.
 *
 * @returns The text, or `''` for a string that is no moment.
 */
export const formatBoardAge = (iso: string, now: Date, timeZone?: string): string => {
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) {
    return '';
  }

  const elapsed = now.getTime() - moment.getTime();
  if (elapsed < MINUTE_MS) {
    return 'Just now';
  }

  if (elapsed < HOUR_MS) {
    return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  }

  const near = nearDay(moment, now, timeZone);
  if (near === 'today') {
    return `${Math.floor(elapsed / HOUR_MS)} hr ago`;
  }

  if (near === 'yesterday') {
    return 'Yesterday';
  }

  const sameYear = dayOf(moment, timeZone).slice(0, 4) === dayOf(now, timeZone).slice(0, 4);

  return dateOf(moment, !sameYear, timeZone);
};
