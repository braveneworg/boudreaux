/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** How much there is of one thing on the board, and how much there should be. */
export interface Holding {
  what: string;
  have: number;
  wanted: number;
}

/** What the board has too little of, each with how much is missing. */
export const shortfalls = (holdings: readonly Holding[]): string[] =>
  holdings
    .filter(({ have, wanted }) => have < wanted)
    .map(({ what, have, wanted }) => `${wanted - have} of ${wanted} ${what}`);
