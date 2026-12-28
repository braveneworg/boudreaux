/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
/** Ctrl-C, a `kill`, and a terminal window that is closed. */
const ENDINGS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** What would end a run before it has cleaned up after itself. */
export interface Interruptions {
  /** Says when to start nothing more. */
  signal: AbortSignal;
  /** Listens no longer: from here on each of them ends the process at once. */
  ignore: () => void;
}

/**
 * Hears whatever would end the process, and has the run end itself: a bot
 * left as an admin on the live board is worse than a run that takes a few
 * seconds to stop. It hears an error nobody waited for as well, over which
 * Node would end the process.
 */
export const hearInterruptions = (say: (line: string) => void): Interruptions => {
  const run = new AbortController();
  const interrupt = (): void => {
    say(
      run.signal.aborted
        ? 'Still signing the bots out.'
        : 'Stopping. The bots are signed out first: wait for it.'
    );
    run.abort(new Error('The run was interrupted'));
  };
  const fail = (cause: unknown): void => {
    run.abort(new Error('Something failed that nobody waited for', { cause }));
  };

  for (const ending of ENDINGS) process.on(ending, interrupt);
  process.on('unhandledRejection', fail);

  return {
    signal: run.signal,
    ignore: () => {
      for (const ending of ENDINGS) process.off(ending, interrupt);
      process.off('unhandledRejection', fail);
    },
  };
};
