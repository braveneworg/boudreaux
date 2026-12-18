/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
'use client';

import { useSyncExternalStore } from 'react';

const MINUTE_MS = 60_000;

/** How often the clock is read: twice a minute, so a minute is never late by more than half. */
const TICK_MS = MINUTE_MS / 2;

// One clock for the page: a board shows a time on every row, and a timer
// each would be a hundred timers.
const listeners = new Set<() => void>();
const clock: { timer: ReturnType<typeof setInterval> | null } = { timer: null };

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  clock.timer ??= globalThis.setInterval(() => {
    listeners.forEach((notify) => notify());
  }, TICK_MS);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && clock.timer !== null) {
      globalThis.clearInterval(clock.timer);
      clock.timer = null;
    }
  };
};

/** The present, rounded down to the minute so it is the same value until the minute turns. */
const minuteNow = (): number => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

/** The server has no reader's clock: a time is written once the page is in a browser. */
const noClock = (): null => null;

/**
 * The present to the minute, as a timestamp, kept current while the page is
 * open so "12 min ago" stays true. `null` on the server and until the page
 * has hydrated: a time written there would be in the server's time zone and
 * would not match what the browser writes.
 */
export const useBoardNow = (): number | null => useSyncExternalStore(subscribe, minuteNow, noClock);
