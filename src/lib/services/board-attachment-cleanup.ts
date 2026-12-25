/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { loggers } from '@/lib/utils/logger';

const logger = loggers.board;

const logFailure = (what: string, error: unknown): void => {
  logger.error(`[board attachments] ${what} failed`, {
    error: error instanceof Error ? error.message : String(error),
  });
};

/**
 * Run work that follows a write and must never fail it (ADR-0034): it logs
 * and never throws, so a storage failure cannot undo a decision already
 * made.
 *
 * @param what - The work, as the log names it: "… failed".
 */
export const boardAttachmentCleanup = async (
  work: () => Promise<void>,
  what: string
): Promise<void> => {
  try {
    await work();
  } catch (error) {
    logFailure(what, error);
  }
};

/**
 * What a check answers, or `false`, logged, when it cannot be made. It
 * decides whether files stay on the CDN, so in doubt they come off: a
 * message that will not play is the lesser fault than a file left public
 * that nobody may see.
 */
export const answeredYes = async (
  check: () => Promise<boolean>,
  what: string
): Promise<boolean> => {
  try {
    return await check();
  } catch (error) {
    logFailure(what, error);

    return false;
  }
};
