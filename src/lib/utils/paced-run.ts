/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** How a paced run is spaced. */
export interface PacedRunOptions {
  /** How long to wait after being asked before running, in milliseconds. */
  lagMs: number;
  /** The least time between two runs, in milliseconds. */
  gapMs: number;
}

/** A run that may be asked for at any rate. */
export interface PacedRun {
  /** Ask for a run: after the lag if none ran inside the gap, else once when the gap is over. */
  ask: () => void;
  /** Give up a run that is waiting or owed. Asking afterwards starts afresh. */
  stop: () => void;
}

/**
 * Space out something that is asked for in bursts: run it a little after
 * the first ask, then at most once more per gap however often it is asked.
 * A burst costs two runs, the first after the lag and one for the rest.
 *
 * @param run - What to run. Called with nothing, from a timer.
 * @param options - The lag before a run and the gap between two.
 */
export const pacedRun = (run: () => void, { lagMs, gapMs }: PacedRunOptions): PacedRun => {
  // One timer at a time: the lag before a run, or the gap after one.
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isOwed = false;

  const runNow = (): void => {
    isOwed = false;
    run();
    timer = setTimeout(() => {
      timer = null;
      if (isOwed) {
        runNow();
      }
    }, gapMs);
  };

  return {
    ask: () => {
      if (timer === null) {
        timer = setTimeout(runNow, lagMs);
      } else {
        isOwed = true;
      }
    },
    stop: () => {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = null;
      isOwed = false;
    },
  };
};
