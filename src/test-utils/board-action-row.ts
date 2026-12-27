/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { BoardActionRun, BoardRunWords } from '@/components/board/use-board-action';

import type { FakeAction } from './fake-action';

/** One row of `board-action-rows.ts`, which says what the rows are. */

export const NOT_REACHED = 'We could not reach the board. Check your connection and try again.';
export const NOT_SENT = 'That did not go through. Check your connection and try again.';

/** A control that runs one action, with what it gives the run already in hand. */
export interface BoardActionControl {
  run: (said?: BoardRunWords) => Promise<unknown>;
  busy: boolean;
  readAgain: () => Promise<void>;
}

interface Expected {
  /** The Server Action the entry names. */
  action: FakeAction;
  /** What the reader is told when the request never arrived. */
  notReached: string;
  refusalSaid: 'in a toast' | 'by its control';
  /** What is read again once it has answered well. */
  readsAgain:
    'every board read' | 'the draft attachment' | 'the reported members' | 'the page' | 'nothing';
}

export interface BoardActionRow extends Expected {
  /** The entry's name, and the page it runs from when that is not its own. */
  label: string;
  /** What the control gives the run. */
  given: unknown;
  /** The hook, as a control mounts it. */
  useControl: () => BoardActionControl;
}

/** One row: what a control gives the run, and what is expected of it. */
export const row = <Input, Answer>(
  label: string,
  useRun: () => BoardActionRun<Input, Answer>,
  given: Input,
  expected: Expected
): BoardActionRow => ({
  label,
  given,
  ...expected,
  useControl: () => {
    const { run, busy, readAgain } = useRun();

    return { run: (said) => run(given, said), busy, readAgain };
  },
});

/** What the reader is told, and what is read again, when an entry's action is run. */
export const expected = (
  action: FakeAction,
  refusalSaid: Expected['refusalSaid'],
  readsAgain: Expected['readsAgain'],
  notReached = NOT_REACHED
): Expected => ({ action, refusalSaid, readsAgain, notReached });
