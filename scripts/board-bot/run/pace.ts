/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
const MINUTE_MS = 60_000;

/** Under the board's limit of 60 a minute for each member, with room for a write it retries. */
const WRITES_A_MINUTE = 52;

export interface WritePace {
  /** Resolves when this member may write once more. */
  turn: (username: string) => Promise<void>;
}

interface PaceSettings {
  perMinute?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Keeps each member inside the board's own write limit, however many topics they are in. */
export const writePace = ({
  perMinute = WRITES_A_MINUTE,
  now = Date.now,
  sleep = wait,
}: PaceSettings = {}): WritePace => {
  const turns = new Map<string, number[]>();

  return {
    turn: async (username) => {
      const past = turns.get(username) ?? [];
      const at = Math.max(now(), (past.at(-perMinute) ?? -Infinity) + MINUTE_MS);
      // Taken before the wait: a second lane that asks meanwhile gets the turn after this one.
      turns.set(username, [...past.slice(-perMinute), at]);
      if (at > now()) await sleep(at - now());
    },
  };
};
