/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
const MINUTE_MS = 60_000;

/** Under the board's limit of 60 a minute for each member, with room for a write it retries. */
const WRITES_A_MINUTE = 52;
/**
 * The board refuses an address its 301st read in a minute, and a page then
 * stands still. One more thing done in a long topic reads some twenty
 * lists again, and a page left open sixty a minute by itself.
 */
const READS_A_MINUTE = 220;

/** Keeps each member inside the board's limits, however many topics they are in. */
export interface BoardPace {
  /** Resolves when this member may write once more. */
  turn: (username: string) => Promise<void>;
  /** Notes that a page of this member's has read the board. */
  read: (username: string) => void;
}

interface PaceSettings {
  perMinute?: number;
  readsPerMinute?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export const boardPace = ({
  perMinute = WRITES_A_MINUTE,
  readsPerMinute = READS_A_MINUTE,
  now = Date.now,
  sleep = wait,
}: PaceSettings = {}): BoardPace => {
  const turns = new Map<string, number[]>();
  const reads = new Map<string, number[]>();

  /** Waits until fewer reads than the most allowed are left in the last minute. */
  const waitToRead = async (username: string): Promise<void> => {
    for (;;) {
      const oldestThatCounts = (reads.get(username) ?? []).at(-readsPerMinute);
      const left = (oldestThatCounts ?? -Infinity) + MINUTE_MS - now();
      if (left <= 0) return;
      // Looked at again afterwards: the page has gone on reading meanwhile.
      await sleep(left);
    }
  };

  return {
    turn: async (username) => {
      await waitToRead(username);
      const past = turns.get(username) ?? [];
      const at = Math.max(now(), (past.at(-perMinute) ?? -Infinity) + MINUTE_MS);
      // Taken before the wait: a second lane that asks meanwhile gets the turn after this one.
      turns.set(username, [...past.slice(-perMinute), at]);
      if (at > now()) await sleep(at - now());
    },
    read: (username) => {
      reads.set(username, [...(reads.get(username) ?? []).slice(1 - readsPerMinute), now()]);
    },
  };
};
