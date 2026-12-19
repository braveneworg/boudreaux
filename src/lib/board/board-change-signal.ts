/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import 'server-only';

import { loggers } from '@/lib/utils/logger';

type BoardChangeListener = () => void;

/**
 * Where the listeners are kept: on the process, not in this module. The
 * server loads more than one copy of a module (a route handler and a Server
 * Action are built apart, and the dev server loads a file again when it is
 * edited), and a set kept here would give the writer one copy and the open
 * streams another.
 */
const globalForBoard = globalThis as typeof globalThis & {
  boardChangeListeners?: Set<BoardChangeListener>;
};

const listeners = (): Set<BoardChangeListener> => {
  globalForBoard.boardChangeListeners ??= new Set();

  return globalForBoard.boardChangeListeners;
};

/**
 * Say that the board every reader sees has changed: a topic or a message
 * was added, approved, removed or restored. It says only that, never what:
 * every reader hears it, whatever they may see, and reads again for
 * themselves.
 *
 * It reaches the readers whose streams this process holds. The site runs as
 * one process; a second one would need a signal both hear, and until then
 * its readers are served by the board's own polling.
 *
 * A listener that throws is noted and skipped, so a broken stream neither
 * fails the write that signalled nor silences the listeners after it.
 */
export const signalBoardChange = (): void => {
  listeners().forEach((listener) => {
    try {
      listener();
    } catch (error) {
      loggers.board.warn('A board change listener failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
};

/**
 * Hear each change to the board.
 *
 * @param listener - Called once for each change signalled.
 * @returns A function that stops the listening; safe to call twice.
 */
export const onBoardChange = (listener: BoardChangeListener): (() => void) => {
  listeners().add(listener);

  return () => {
    listeners().delete(listener);
  };
};
