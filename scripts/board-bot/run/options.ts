/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { parseArgs } from 'node:util';

const MOST_THREADS = 10_000;

export interface Options {
  /** On the live database, from the env files, and not on Docker. */
  isLive: boolean;
  threads: number;
  /** Runs the build that is there and makes no new one. */
  keepsBuild: boolean;
  /** Films the clips once the board is full. */
  films: boolean;
  /** Does not ask before it deletes. */
  isSure: boolean;
}

/** Reads the options of `board:bot` and `board:bot:clear`. @throws On one that makes no sense. */
export const readOptions = (args: string[]): Options => {
  const { values } = parseArgs({
    // pnpm hands on the `--` that some write before a script's options.
    args: args.filter((arg) => arg !== '--'),
    options: {
      live: { type: 'boolean', default: false },
      threads: { type: 'string', default: String(MOST_THREADS) },
      'keep-build': { type: 'boolean', default: false },
      film: { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
    },
  });
  const threads = Number(values.threads);
  if (!Number.isInteger(threads) || threads < 1 || threads > MOST_THREADS) {
    throw new Error(`--threads is a whole number up to ${MOST_THREADS}`);
  }
  if (values.live && values.film) {
    throw new Error('--film is for a board on Docker: a live one could show a member’s name');
  }
  if (values.live && values.yes) throw new Error('--yes is not taken with --live: it asks');

  return {
    isLive: values.live,
    threads,
    keepsBuild: values['keep-build'],
    films: values.film,
    isSure: values.yes,
  };
};
