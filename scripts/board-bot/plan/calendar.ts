/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { SeededRandom } from './random';

/** A stretch of time, both ends included. */
export interface Span {
  from: Date;
  to: Date;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long before the run the last message may be: nothing is dated while the bots still post. */
const QUIET_MS = 10 * MINUTE_MS;

/** The twelve months before a run. */
export const yearBefore = (run: Date): Span => {
  const from = new Date(run);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return { from, to: new Date(run.getTime() - QUIET_MS) };
};

/** Under 1, moments crowd towards the end of a span: about seven in ten fall in its later half. */
const CROWDING = 0.58;

/** The odds that a moment in this hour is kept, by the hour in New Haven. */
const NIGHT = 0.12;
const MORNING = 0.6;
const oddsAt = (hour: number): number => {
  if (hour >= 1 && hour < 8) return NIGHT;
  return hour >= 8 && hour < 12 ? MORNING : 1;
};

const NEW_HAVEN_HOUR = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  hourCycle: 'h23',
  timeZone: 'America/New_York',
});

/** How often a moment in a quiet hour is drawn again before it is taken as it is. */
const DRAWS = 12;

/** A moment in a span: more likely late in it than early, and by day than by night. */
export const busyMoment = ({ from, to }: Span, random: SeededRandom): Date => {
  const length = to.getTime() - from.getTime();
  const draw = (): Date =>
    new Date(from.getTime() + Math.floor(length * random.fraction() ** CROWDING));

  for (let tries = 1; tries < DRAWS; tries += 1) {
    const moment = draw();
    if (random.chance(oddsAt(Number(NEW_HAVEN_HOUR.format(moment))))) return moment;
  }
  return draw();
};

/** A moment some time after another: minutes to most of a day, short waits likelier. */
export const soonAfter = (moment: Date, random: SeededRandom): Date => {
  const wait = 2 * MINUTE_MS + 20 * HOUR_MS * random.fraction() ** 3;
  return new Date(moment.getTime() + Math.floor(wait));
};

/** Who wrote something, and when. */
export interface Written {
  author: string;
  at: Date;
}

/** Which minutes each member has posted in. */
export interface MinuteBook {
  /** The moment asked for, or the same second of the first minute after it the member is free in. */
  claim: (author: string, at: Date) => Date;
}

/**
 * Keeps each member to one post a minute, far inside the board's limit of
 * ten, so that no two of their messages carry a date a person could not
 * have written them at.
 *
 * @param already - What is on the board before the plan.
 */
export const minuteBook = (already: readonly Written[] = []): MinuteBook => {
  const nameOf = (author: string, at: Date): string =>
    `${author} ${Math.floor(at.getTime() / MINUTE_MS)}`;
  const taken = new Set(already.map(({ author, at }) => nameOf(author, at)));

  return {
    claim: (author, at) => {
      let free = at;
      while (taken.has(nameOf(author, free))) free = new Date(free.getTime() + MINUTE_MS);
      taken.add(nameOf(author, free));
      return free;
    },
  };
};
