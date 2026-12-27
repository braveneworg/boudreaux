/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** This many failures with nothing done between them, and the rest would fail too. */
const FAILURES_IN_A_ROW = 8;

/**
 * Does the jobs in the order given, several at a time. One that fails is
 * passed over: the next run plans it again.
 *
 * @returns What failed.
 * @throws When so many fail in a row that the site or the browser must be gone.
 */
export const inLanes = async <Job>(
  jobs: readonly Job[],
  lanes: number,
  run: (job: Job) => Promise<void>
): Promise<Error[]> => {
  const waiting = [...jobs];
  const failures: Error[] = [];
  let inARow = 0;

  const lane = async (): Promise<void> => {
    for (let job = waiting.shift(); job !== undefined; job = waiting.shift()) {
      try {
        await run(job);
        inARow = 0;
      } catch (error) {
        failures.push(error instanceof Error ? error : new Error(String(error)));
        inARow += 1;
        if (inARow >= FAILURES_IN_A_ROW) {
          waiting.length = 0;
          throw new Error(`${inARow} in a row failed`, { cause: error });
        }
      }
    }
  };

  await Promise.all(Array.from({ length: lanes }, lane));
  return failures;
};
