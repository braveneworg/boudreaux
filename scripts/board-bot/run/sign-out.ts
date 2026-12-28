/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { endRun } from './accounts';
import { withTries } from './lanes';

import type { ToolDatabase } from '../../database/open-database';

/** A connection that dropped is usually back within half a minute. */
const TRIES = 6;
const PAUSE_MS = 5000;

interface SignOutOptions {
  /** Told at once when it fails: the error itself may give way to what ended the run. */
  warn: (line: string) => void;
  pauseMs?: number;
}

/**
 * Signs every bot out and takes its role back, again and again while the
 * database does not answer: a bot left as an admin is the worst a run can do.
 *
 * @throws When it still does not, with the reason of the last try.
 */
export const signEveryoneOut = async (
  database: ToolDatabase,
  { warn, pauseMs = PAUSE_MS }: SignOutOptions
): Promise<void> => {
  try {
    await withTries(TRIES, () => endRun(database), pauseMs);
  } catch (error) {
    warn('THE BOTS ARE STILL SIGNED IN, one as an admin and three as moderators. Run this again.');
    throw error;
  }
};
