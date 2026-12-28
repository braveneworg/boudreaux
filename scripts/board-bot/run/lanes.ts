/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { setTimeout as delay } from 'node:timers/promises';

/** This many failures with nothing done between them, and the rest would fail too. */
const FAILURES_IN_A_ROW = 8;

/** What was thrown, as an error whatever it was. */
export const asError = (thrown: unknown): Error =>
  thrown instanceof Error ? thrown : new Error(String(thrown));

/**
 * Does the jobs in the order given, several at a time. One that fails is
 * passed over: the next run plans it again. Two jobs of one `whose` are never
 * done at once.
 *
 * @returns What failed.
 * @throws When so many fail in a row that the site or the browser must be gone.
 */
export const inLanes = async <Job>(
  jobs: readonly Job[],
  lanes: number,
  run: (job: Job) => Promise<void>,
  whose?: (job: Job) => string
): Promise<Error[]> => {
  const waiting = [...jobs];
  const busy = new Set<string>();
  const failures: Error[] = [];
  let inARow = 0;
  let gaveUp: Error | undefined;

  // A lane that finds only jobs of those at work ends: whoever is at work goes on with them.
  const next = (): Job | undefined => {
    const index = waiting.findIndex((job) => !whose || !busy.has(whose(job)));
    return index === -1 ? undefined : waiting.splice(index, 1).at(0);
  };

  const lane = async (): Promise<void> => {
    for (let job = next(); job !== undefined; job = next()) {
      const owner = whose?.(job);
      if (owner !== undefined) busy.add(owner);
      try {
        await run(job);
        inARow = 0;
      } catch (error) {
        failures.push(asError(error));
        inARow += 1;
        if (inARow >= FAILURES_IN_A_ROW) {
          waiting.length = 0;
          gaveUp ??= new Error(`${inARow} in a row failed`, { cause: error });
        }
      } finally {
        if (owner !== undefined) busy.delete(owner);
      }
    }
  };

  await Promise.all(Array.from({ length: lanes }, lane));
  if (gaveUp) throw gaveUp;
  return failures;
};

/** Does something again when it fails: for what a moment without a network can undo. */
export const withTries = async (
  tries: number,
  run: () => Promise<void>,
  pauseMs = 0
): Promise<void> => {
  try {
    await run();
  } catch (error) {
    if (tries <= 1) throw error;
    await delay(pauseMs);
    await withTries(tries - 1, run, pauseMs);
  }
};
